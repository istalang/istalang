---
description: fifth cold review of proposal 22 (type conditions), after the round-4 fixes (bare form reads parameters, `let` decided by use, formatter over resolved names) — soundness, consistency and completeness against the spec and the round-4 findings; read before revising proposal 22 again or writing its plan
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, type-match]
---

# Review: proposal 22, type conditions (round 5)

```
REVIEW: plan (language proposal), round 5
VERDICT: approve — the two minors are one-line fixes in the text, no redesign
```

This is a second opinion, not an instruction. Check each finding against the spec and decide for
yourself.

The proposal now hangs together:
- The bare form reads by declaration and nothing else, as in Kotlin (`<U, T : U>`).
- A type parameter never widens.
- `extends` takes any struct type known where it is written.
- A repeated `infer` variable is an ordinary condition (`exactly T`).

Every structural finding from earlier rounds is closed. What remains is two claims the text makes
that the rules don't quite back, and two wording leftovers.

Counts: 0 blocker, 0 major, 2 minor, 2 nit.

## Round 4 findings

| # | Finding | Status |
| --- | --- | --- |
| U1 | The bare form's "holding a parameter" error | **Resolved.** A parameter is read as `within`, as in Kotlin, and `Pair<infer T, exactly T>` is the identity test. That changes the existing `case Pair<infer T, T>:`; see V1. |
| U2 | `let` widening of type parameters | **Resolved.** A type parameter never widens. A `let` of an entry's opaque type is decided by its uses, as §7.1 decides a `let`'s type arguments: the swap and `s.title = x` work, and so does `p = p + 1`. |
| U3 | §4.6 reduction dropped for struct-constrained parameters | **Resolved.** The rule is kept for `in` and for struct constraints. One wording leftover: V4. |
| U4 | `case { id: infer K }:` silently missing declared structs | **Resolved.** It now gets a warning suggesting `case extends { … }:`, which `case within struct { … }:` silences. |
| U5 | `extends` refusing an alias of a struct type | **Resolved.** An alias is read as the struct type's fields, with a behaviour row. |
| U6 | "A condition that is not a union is not met by a union" | **Resolved.** The rule now says "A struct constraint is not met by a union". The new limit, at most one subject member per struct constraint, is sound and keeps narrowing to a struct type. |
| U7 | `T["x"]` over getters vs stored-only `keyof` | **Resolved.** `keyof`, mapped types and field loops stay over stored fields, and the §5.2 spec changes say so. |
| U8 | `exactly` vs `==` in `where` | **Resolved.** "Why its own grammar" gives the reason: `where` relates two written types, as an expression relates two values. |
| U9 | Which bare-form row a trait holding a parameter takes | **Resolved (moot).** |

## Findings

### Minor

**V1. `case Pair<infer T, T>:` changes meaning, from identical to "within", and neither the behaviour
table nor the migration records it.** *(Principle: no silent behaviour change.)*
- §4.6 today says "a later bare `T` in `P` must be that same part". Under Rule 6 the bare `T` is now
  `within T`.
- So `Pair<Int?, Int>` against `case Pair<infer T, T>:` matches now (with `T = Int?`) and doesn't
  match in the spec.
- The corpus has no use outside the spec. Still, the rule is a spec sentence that implementations
  and tests follow.

*Fix:*
- Add a row: "`case Pair<infer T, T>:` on `Pair<Int?, Int>` | no match | matches; identity is
  `exactly T`".
- Add to the migration: "a repeated `infer` variable → `exactly T`".
- In the §4.6 spec changes, replace the repeated-variable sentence instead of only dropping it.

**V2. "A struct type and `extends { … }` differ in width only" is false: they also differ in
declared vs anonymous.** *(Rule 4 and Decision 6.)*
Rule 2 says "a declared struct is not within a struct type", and `Point3` is refused by
`within struct { x: Int }`. So for `struct P1 { x: Int }`, which has exactly that width,
`T extends { x: Int }` admits `P1` and `T within struct { x: Int }` refuses it. A reader who trusts
"width only" will expect `P1` to pass.

*Fix:* "differ in width and in what they admit: the struct type has exactly its fields and admits
only struct types, never a declared struct; `extends` admits any struct with the fields". Update
Decision 6 to match.

### Nit

- **V3.** Implementation notes: "The formatter reads names … through a seam from name resolution,
  passed in at its composition root." That seam already exists. Since `formattingOf`
  (`compiler/compile.ts`) gives the formatter bare-`any` groupings and alias spellings as data,
  keyed by syntax node, for a module a program holds, and nothing otherwise (architecture.md,
  "format"), the rule "keep the written form where resolution gives no answer" is that seam's
  existing behaviour. Name it, and say that a trait-or-type fact per condition operand joins that
  data. Don't describe it as a new seam: a second route for "what only resolution tells the
  formatter" would be a double standard.
- **V4.** Rule 2: "stays for `in` and for a parameter with a struct constraint". A union condition
  holding a struct constraint, `S extends { x: Int } | None`, admits `None` and `Never`, so it is
  excluded. Write "a parameter whose condition is a struct constraint, not a union holding one".

## Root causes

There is no new structural cause. Both minors are leftover claims written before a rule changed
(Rule 6's repeated variable; "width only", written before declared structs joined `extends`). This
is RC-G again at a smaller scale: when a rule changes, search the text for its old claims,
including the Decisions list and the spec-change list.
