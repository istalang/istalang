---
description: fourth cold review of proposal 22 (type conditions) at a6988ea54 (brace exception narrowed to mapped types, join rewrites, and/or precedence, one spelling rule) — status of the third review's findings, new findings ranked by severity, root causes; read before revising proposal 22 again or writing its spec changes
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, shapes, language, spec]
---

# Review: proposal 22, type conditions (cold, round 4, at a6988ea54)

```
REVIEW: plan (language proposal, no code)
VERDICT: changes required — 1 major (small text change), 1 minor, 1 nit
```

This is a second witness, not a ruling: check each finding against the proposal and the spec
yourself and decide.

Round 3's major is fixed: `within`/`exactly` no longer change what braces mean, and fmt's target is
"bare, else keyword". What remains: three of the new join rewrites change meaning (my round-3
suggestion was part of the cause), and the mapped-type exception rests on a claim §5.2
contradicts.

## Status of the third review (`proposal-review-done-3.md`)

| # | Finding | Status |
| --- | --- | --- |
| M1 | Brace exceptions made braces a type by context; "shortest" form | **Fixed** for `within`/`exactly`/`in`; "bare, else keyword" replaces "shortest". The mapped-type exception remains (new minor 1) |
| m1 | `and`/`or` precedence; `or` not tied to union conditions | **Fixed**: `and` binds tighter, parentheses group, and "a union condition" covers `\|` and `or` |
| m2 | One-reading spellings still errors | **Fixed**, but three of the rewrites change meaning (new major 1) |
| m3 | Trait `x: T` contradicted the policy and the Migration | **Fixed**: named as a deliberate exception in both places (decision 4 stands) |
| m4 | Spelling rule stated twice, differently | **Fixed**: one decision, 23 |
| n1 | Headline example not canonical | **Fixed** |
| n2 | Over-wide lines, dangling "They" | **Fixed** where flagged |
| n3 | `S in { … }` unstated | **Fixed**: the "a condition" error |

## Major

### 1. Three join rewrites don't preserve meaning, though fmt promises "exactly the same meaning"

*Principle: a formatter never changes semantics (Rule 3's own promise); no double standards.*

Rule 2 rewrites `S in A or in B` and `T exactly A or exactly B` to `in A | B`, and `in U and within V`
to `in U & V`. Union and meet aren't per-member operations: `|` merges a member into a wider one
(§4.2 "A set"), and `&` cuts a member down rather than dropping it.

```ista
S in Int or in 1 | 2            # admits Int, 1, 2
S in Int | 1 | 2                # §4.2 merges 1 and 2 into Int: admits Int only

T exactly (X | Y) or exactly Z  # admits X | Y (whole) or Z
T in X | Y | Z                  # admits X, Y or Z, never X | Y

S in Int | Bool and within (Int - 0) | Bool   # admits Bool (Int isn't within Int - 0)
S in (Int | Bool) & ((Int - 0) | Bool)        # = in (Int - 0) | Bool: admits Int - 0 too
```

`exactly T and C` → `exactly T` has the same problem when `T` is a type parameter. Whether `T`
meets `C` isn't known where the condition is written, so dropping `C` drops a requirement the body
may use (`x: exactly U and Comparable` in a shape member).

Round 3 suggested these rewrites "for non-unions". The proposal took them unconditionally, and
the caveat was incomplete anyway: the merge case involves no union operand.

**Fix (simplest):** fmt rewrites only spellings that differ in syntax alone: keyword ↔ bare,
`and`/`or` between bare parts ↔ `&`/`|`, `T: _`, `case _ extends C`. A join that would have to
*compute* a type (`in … or in …`, `exactly … or exactly …`, `in U and within V`, `exactly T and C`)
stays as written. It is valid, and an error only when only `Never` meets it. That removes three
rewrite rules and their correctness conditions, and Rule 2's "Joins with one reading are rewritten"
bullet shrinks to a pointer to Rule 3.

## Minor

### 1. The mapped-type exception rests on "the member opens the braces", which §5.2 contradicts

Rule 1: braces holding a mapped member are a struct type, "since … the member opens the braces". But
§5.2 puts named entries before the mapped one: `{ id: String, [F in keyof(S)]: S[F].Data }`. So
the kind is decided by the last member, and the two lines below differ only after the comma:

```ista
fn f<S: { id: String, [_]: Int }>               # a shape: every other stored field an Int
type D<S: {}> = { id: String, [F in keyof(S)]: S[F] }   # a struct type
```

`[_]` and `[F in …]` also look alike, and they are the two bracketed members.
**Fix:** drop the last exception: a mapped struct type is written `struct { [F in keyof(S)]: … }`,
as every other struct type is. "Braces are a shape, `struct { … }` a struct type" then holds with
no exception, and Rule 1, decision 2, the parser note and the §0/§5.2 change lose their "except"
clauses. The cost is the word `struct` in mapped aliases, part of the brace migration already
planned.

## Nits

1. Stale text: "What changes in power" still says "Braces as a type outside a mapped type or a
   `within`/`exactly` root".

## Root causes

1. **A rewrite promised as meaning-preserving was specified by example, not checked against the
   type operators' algebra.** `|` and `&` merge and cut members (§4.2), so "the same set of
   instantiations" doesn't follow from "the same words joined". Limit fmt to syntactic
   equivalences and nothing needs proving.
2. **The last exception was justified by a fact not checked against the spec** (where the mapped
   member stands). The same habit fixed in rounds 2 and 3 for change lists: verify the claim by
   grep, not from the example at hand.
