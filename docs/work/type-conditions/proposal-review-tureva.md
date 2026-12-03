---
description: fourth cold review of proposal 22 (type conditions), after the bare-form and `exactly` revision — soundness, consistency and completeness against the spec and the round-3 findings; read before revising proposal 22 again or writing its plan
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, type-match]
---

# Review: proposal 22, type conditions (round 4)

```
REVIEW: plan (language proposal), round 4
VERDICT: approve with debt, once U1 and U2 are decided
```

This is a second opinion, not an instruction. Check each finding against the spec and decide
yourself.

The revision is a real simplification:
- One condition grammar now covers every site, entries and pattern positions included.
- `exactly` replaces both `:=` and `== T`.
- `_` is one concept.
- Bare braces are a type everywhere except after `extends`.
- Reversing Decision 20 removes round 3's major.

Two new rules now cause most of the trouble:
- the bare form's "a type holding a parameter is an error" row;
- the `let` widening.

Each one contradicts something else the proposal states.

Counts: 0 blocker, 2 major, 5 minor, 2 nit.

## Round 3 findings

| # | Finding | Status |
| --- | --- | --- |
| T1 | A union meeting a struct constraint per member | **Resolved** by Decision 20: a union never meets one, and §8.2's trait with fields covers the shared-field case. One part remains: Rule 2 still drops §4.6 reduction for struct-constrained parameters. See U3. |
| T2 | Trait fields vs entries for braces and traits | **Resolved.** Trait fields take `within` and `in`. `extends` and `exactly` in a trait field are errors that give the reason (`any(Priced)`). Bare braces are a type in both places now. Round-1 M5 is fully resolved. |
| T3 | Inference through `:=` entries; "An `extends` stays a check" | **Resolved.** `exactly` gives a parameter as both bounds, and the `get2` row is added. The sentence now says "a trait condition stays a check". |
| T4 | Recursive-alias sentence; Rule 1's self-naming wording | **Resolved.** |
| T5 | Short-form reading stated three times; `extends Int \| None` | **Resolved.** There is one bare-form table in Rule 2, and the error is stated. |

## Findings

### Major

**U1. The bare form's "a type parameter, or a type holding one, is an error" contradicts its own
rationale, breaks Rule 6's example, and departs from the peer the bare form claims to follow.**
*(Decision 21. Principles: one meaning per form, and least surprise.)*
- **The rationale is false.** The row says "its kind is not known where it is written". Two lines
  later Rule 2 says "a name is a trait or a type by its declaration, and no substitution turns one
  into the other". A type parameter, an associated type, `S["x"]` and an `infer` variable are all
  types by declaration, so `T: P` can only mean `T within P`.
- **It makes the spec's own example an error.** Rule 6 says "A repeated variable must be the
  identical part (`case Pair<infer T, T>:`)". `Pair<infer T, T>` is not a type, so by Rule 2's
  "largest type written" the nested `T` is a bare form, and its row is "an `infer` variable → error
  naming `within`". Even read as `within`, it would ask for inclusion, while Rule 6 wants identity.
- **It taxes common patterns.**
  - `type Eq<A, B> = match A: case B: …`, TypeScript's `A extends B ? …`, now has to be written
    `case within B:`.
  - Every entry that names a parameter needs the keyword: `value: within V`,
    `next: within S?`.
- **It departs from the peer.** Kotlin reads `fun <T, U : T>` as an upper bound, which is `within`.
  The bare form says it "follows … Kotlin and Swift `:`".

*Fix (the human's call, since it revises Decision 21):*
- Drop the row. A type holding parameters is a type, so its bare form reads `within`, the same as
  every other type.
- Write the repeated variable with the identity condition the grammar already has,
  `case Pair<infer T, exactly T>:`, and delete Rule 6's special repeated-variable rule.
- Keep the error only for braces holding a keyword, which really are a condition.

**U2. Rule 3's widening applies to type parameters, which breaks ordinary generic code and makes a
`let` change what typechecks.** *(Decision 23. Principle: local reasoning.)*
"A type known only to be within a bound widens to it wherever a literal widens". A `T: Int` is
exactly such a type, and §7.1 widens every `let`. So:
- `fn least<T: Int>(xs: Array<T>) -> T` with the body
  `let m = xs[0]; for x in xs: if x < m: m = x; m` is now an error. `m` is an `Int`, and the result
  must be a `T`. In the spec `m` is a `T`, and neither TypeScript nor Kotlin widens a type variable.
- Rule 4 says `s.title = t.title` works under any entry. Yet `let x = t.title; s.title = x` is
  refused, because `x` widened to `String` and the field needs `exactly`. Naming an intermediate
  value changes the verdict.

*Fix:* limit the widening to the opaque projections the motivating case needs, `S["x"]` (and
`K.Key` if wanted), which have no name a user could write in a `let`. Type parameters keep their
own type. Better still, drop Decision 23 and write `let p: Int = s.price`, which is one annotation
and no new rule. The inference fallback (`top`/`max`) is a separate rule and can stay.

### Minor

**U3. §4.6 reduction is still dropped for struct-constrained parameters, though nothing justifies
it now.** *(T1's remainder.)*
Rule 2 keeps "stands for neither `Never` nor a union" for `in` only, and says a match "on a
parameter with an `extends`" stays unreduced. With Decision 20 reversed, Rule 4 says only a struct
type meets a struct constraint, "never a union", and `Never` is no struct type. So
`S extends { x: Int }`, or `S extends Point`, stands for neither, as in the spec. Dropping the rule
makes a type `match` on `S` that reduces today stop reducing, and no row in "What changes in
behaviour" records it.
*Fix:* keep §4.6's rule for `in` and for a parameter whose conditions include a non-union struct
constraint.

**U4. `case { id: infer K }:`, the most common TypeScript idiom, silently never matches a declared
struct.** *(Principle: least surprise.)*
Bare braces are a type, so the case asks `within struct { id: K }`. A declared struct is never
within a struct type, so the case simply falls through. Rule 8's hint only fires on error 5001, and
a case that doesn't match reports nothing. In a generic alias, the unreachable-case warning can't
see it either. The behaviour table lists the change, but a user writing new code gets no signal.
*Fix:* make bare braces that hold an `infer`, as a case's pattern, an error naming `extends` (and
`within` for the struct type). A struct-type test with an inference variable is rarely meant. The
narrower alternative is a warning.

**U5. `extends` takes a declared struct but refuses an alias of a struct type.** *(No double
standards; Decision 14, "the spelling never decides".)*
- `T extends Point` is read as `Point`'s fields.
- `T extends struct { x: Int }` is the open constraint.
- With `type P = struct { x: Int }`, `T extends P` is an error.

The alias, the braces and the declaration all name fields known at declaration, so the error rests
on spelling alone.
*Fix:* "`extends` takes a trait or a struct type, declared, aliased or written in braces, read as
its fields", one row in place of two.

**U6. "A condition that is not a union is not met by a union" is false for traits and for
`within`.**
- §8.2 lets `Int | Email` pass where `T: Stringable` is expected, and the same sentence cites §8.2
  for traits with fields.
- `"a" | "b"` is within `String`.

*Fix:* "A struct constraint is not met by a union (Rule 4)."

**U7. `T["x"]` over a trait field includes getters, while §5.2 has `S[K]`, `keyof` and struct
constraints see stored fields only.**
Rule 4 makes entries and trait fields one kind of condition. But an entry is met by a stored field
only, while a trait field is also met by a getter, and `T["price"]` is defined over both. This
leaves two questions open:
- Is `keyof(T)` for `T extends Priced` defined?
- Does `T["price"]` behave like `S["price"]` in a mapped type or a field loop?

*Fix:* in §5.2's spec changes, give `T[K]` over required fields (a stored field or a getter,
read-only), and state that `keyof` and field loops stay stored-only, so are not defined through a
trait's fields.

### Nit

- **U8.** Identity is spelled two ways: `exactly` in a condition, and `==` in `where` (the grid
  shows both). Decision 12 calls binder conditions `where`'s inline form, while Rule 7 says `where`
  is "not Rule 1's condition". Either give the reason for `==` in Rule 9, or let `where` take
  `exactly` too. Reconcile the two wordings.
- **U9.** The bare-form table should say the trait row applies whatever the trait's arguments are,
  so `T: Into<T>` reads `extends` and not the "holding a parameter" row. This becomes moot if U1 is
  fixed.

## Root causes

- **RC-F: a rule's scope stated by a broad category instead of the case that motivated it**
  (U1, U2, U6). Each motivating case is narrow:
  - "the reader can't tell what `P` is", which is true only for `extends P`;
  - "`let p = s.price; p = p + 1`", an opaque projection;
  - "a union doesn't meet a struct constraint".

  Each rule was written for a whole category (every type holding a parameter, every type known
  within a bound, every condition), and the category catches cases the rule wasn't meant for.
  Before writing a rule, state the motivating case and test the rule against the nearest
  neighbours outside it (a type parameter, a trait, `within`).
- **RC-G: a reversed decision not traced back through its consequences** (U3). Decision 20's first
  version changed reduction. Reversing it restored the premise but left the consequence in place.
