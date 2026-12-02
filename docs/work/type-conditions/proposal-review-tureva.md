---
description: third cold review of proposal 22 (type conditions), revised twice — soundness, consistency and completeness against the spec and the round-2 findings; read before revising proposal 22 again or writing its plan
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [review, proposal, type-conditions, generics, type-match]
---

# Review: proposal 22, type conditions (round 3)

```
REVIEW: plan (language proposal), round 3
VERDICT: approve with debt, once T1 is decided
```

This is a second opinion, not an instruction. Check each finding against the spec and decide for
yourself.

Every round-2 finding is resolved. The core reads cleanly now:
- A type parameter or an alias is a type, so it stands after `within`.
- `extends` takes a trait or braces.
- An entry is a condition on `S["x"]`, using the short form.

What remains comes mostly from one new decision, 20 ("a struct constraint is met by a union per
member"). The text applies it in Rule 2 but never carries it through to the operations that assume
a struct-constrained parameter is one struct.

Counts: 0 blocker, 1 major, 2 minor, 2 nit.

## Round 2 findings

| # | Finding | Status |
| --- | --- | --- |
| R1 | Entries naming a type parameter: self-reference, body knowledge, inference | **Resolved.** A parameter is a type (Rule 2). `next: S?` is `S["next"] within S?`, self-reference is allowed (Rules 1 and 4), and `get` infers `V = Int` (Rule 3). The leftover about `:=` is T3. |
| R2 | `infer` inside a trait's arguments | **Resolved.** It binds the instantiation the subject meets, using the closest-one rule; a tie is an error. `ItemOf` is in the examples. |
| R3 | Rule 8's positions narrower than Rule 2's "top" | **Resolved.** Union members and `&` parts are listed. |
| R4 | Recursive shape aliases after `extends` | **Resolved by design.** An alias is a type, so it can't follow `extends`. The leftover sentence is T4. |
| R5 | §4.6's "stands for neither" | **Resolved.** It is kept for `in` only. The cost of that is part of T1. |
| R6 | `is` in two columns of the grid | **Resolved.** |
| R7 | Unreachable type-match cases | **Resolved.** They warn, with §11.4's collapse exception. |
| R8 | Inference between parameters; the expected type | **Resolved.** `within` bounds both ways, and the expected type counts. |
| R9 | Proposal 12's open question 2 | **Resolved.** Rule 4 says "proposal 12 may widen this to tuples", and Decision 13 records it. |
| R10 | `Number` undefined | **Resolved.** |
| R11 | Vacuous `<S in Status extends Encodable>` | **Resolved.** |
| R12 | Contextual-keyword wording | **Resolved.** The list includes "after … `and`". `and` is already reserved (§2.2). |
| R13 | The `match (T,)` hint | **Resolved.** It shows `case (_ == U,):`. |

Round-1 M5 (a trait field is exact, an entry fits) is now resolved for type operands by Decision 17.
T2 covers what remains.

## Findings

### Major

**T1. "A union meets a struct constraint per member" contradicts Rule 4 and leaves undefined every
operation that treats `S` as one struct.** *(Decision 20. Principles: one meaning per form, and
reduce to existing features.)*
- **Contradiction in the text.** Rule 2 says "`T extends { x: Int }` takes `Point3 | Pixel`". Rule
  4 says "only a struct type meets one", and a union is not a struct type.
- **The scope is too wide.** Rule 2 says "A condition met by a union is met per member", and a
  trait is a condition too. Read literally, `Int | String` meets a trait with a static requirement
  (`T.zero()`). §8.2 forbids that: a union meets a trait per member only when the trait could
  follow `any`.
- **Operations left undefined for `S = Point3 | Pixel`.** Each of these assumes one struct today:
  - `keyof(S)` (§5.2 "takes exactly one type");
  - `S[K]` for `K in keyof(S)`;
  - mapped types `{ [F in keyof(S)]: … }`;
  - field loops `for K in keyof(S)`;
  - an update copy `struct{...s, x: 5}`;
  - "a literal building an `S`", which Rule 4 lists;
  - std's `struct Entry<S extends struct, K in keyof(S)>`.

  Bare `struct` ("any struct") inherits the same question.
- **Reduction is lost, and nothing records it.** Today §4.6 reduces a type `match` on a parameter
  with a struct constraint because that parameter "stands for neither `Never` nor a union". Rule 2
  now leaves every `extends` parameter unreduced, because a union of no members (`Never`) meets
  "per member" vacuously. So `match S` in a generic body that reduces today stops reducing.
  "What changes in behaviour" has no row for this.

*Fix (the human's call, since it revises Decision 20):*
- **(a) Recommended, smaller.** A struct constraint is met by one struct type, as Rule 4 and §4.6
  already say. A union of structs that share a field goes through the mechanism §8.2 already has:
  - Rule 4 makes `trait HasX { x: Int }` the named open set of fields.
  - §8.2 lets a union meet an any-able trait per member.

  So `T extends HasX` already takes `Point3 | Pixel`. Drop the second mechanism. Scope Rule 2's
  sentence to "a union condition" (`{ x: Int } | None`, Decision 19), whose body has to narrow
  before any struct-only operation anyway.
- **(b) Keep Decision 20.** Then define each operation above for a union `S` (`keyof` as the common
  keys, as in TypeScript; no literal or spread unless `S` is one struct). Restrict Rule 2's sentence
  to struct constraints. Add rows for the lost reduction, and for `Never` now being admitted, to
  "What changes in behaviour" and to §4.6 and §8.1 in the spec changes. §8.1 says "`Never` included
  unless its constraint rules that out".

### Minor

**T2. "A trait with fields and braces ask the same" holds only for type operands.** *(M5's remainder.
Principle: one meaning per form.)*
Rule 4 reads a trait field `price: Int` as `Self["price"] within Int`, which matches the entry. But
a trait field's type is a type, while an entry's `:` uses the short form:
- `trait T { meta: { id: Int }? }` asks for the exact shape. Rule 8 has the formatter write
  `struct { id: Int }` there. The entry `meta: { id: Int }?` reads open.
- `trait T { label: Stringable }` is an error (a bare trait in a type). The entry
  `label: Stringable` is an `extends`.

The narrowing has a reason: a field read through `any(T)` needs a type. But the claim, and
Decision 17's wording, say more than the rule gives.

*Fix:* say "for a type operand, `within` as an entry's `:` is". Note that braces in a trait field
read exact, and that a trait there is an error suggesting `any(C)`, or an associated type
`type Label extends C` with `label: Self.Label`.

**T3. Rule 3's "An `extends` stays a check" collides with the `get` row, and `:=` entries naming a
parameter don't infer.**
- `S extends { value: V }` is an `extends`, yet its entry bounds `V` (the `get` row).
- In the spec, an exact entry decides `V` (§8.1, "another parameter's constraint decides"). The
  migration turns those entries into `value := V`, and Rule 3 only says that `within` joins
  inference. So `fn get<V, S extends { value := V }>(s: S) -> V` with `get(Item{value: 1})` now
  infers `V` from nothing and asks for a type argument.

*Fix:* write "a trait condition stays a check; an entry's `within` joins inference, and an
`== V` (`:=`, or `where X == V`) gives `V` as both bounds." Add the `:=` form of `get` to Rule 3's
table.

### Nit

- **T4.** Rule 4's sentence "a recursive alias read as a shape, `type List = …`, is checked the
  same way" no longer has a site, because an alias never follows `extends`. Inclusion into a
  recursive alias is already §4.6's structural identity. Drop the sentence, or say "inclusion into
  a recursive struct type assumes itself". In Rule 1, "an `extends` may name its own … in an entry"
  really means "anywhere inside an `extends` operand, its entries' `within`s included". Say that.
- **T5.** The short-form reading (a type as `within`; a trait or braces as `extends`; member by
  member) is stated three times: in Rule 2 (members of an `extends` union), Rule 4 (`:`) and Rule 6
  (`case P:`). Name it once in Rule 2, "the short form", and refer to it from the other two. While
  there, say whether an `extends` operand that holds only types (`T extends Int | None`) is the
  "a type: `within`" error. It should be, but the text implies it only through "beside a condition".

## Root causes

- **RC-D: a decision added as a sentence instead of re-derived through its consumers** (T1, and T3
  in part). Decision 20 changes what a struct-constrained parameter can stand for. The spec has
  about seven operations, plus §4.6 reduction, that rely on "one struct". One sentence in Rule 2
  changed the admission but none of those consumers. This is the same pattern as round 2's RC-C,
  one level down. Before adding an admission rule, list who reads the old guarantee.
- **RC-E: two mechanisms for "a union whose members share a field"** (T1, T2). §8.2's union meeting
  an any-able trait, plus Rule 4's trait-with-fields, already says it. Decision 20 adds a second
  path through struct constraints, so the two must now agree on unions, `Never` and object safety.
  One path (fix a) removes T1 outright, and it narrows T2 to its stated reason, `any`.
