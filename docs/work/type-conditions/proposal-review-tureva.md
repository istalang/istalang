---
description: second cold review of proposal 22 (type conditions), revised — soundness, consistency and completeness against the spec, proposal 12 and the first review's findings; read before revising proposal 22 again or writing its plan
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [review, proposal, type-conditions, generics, type-match]
---

# Review: proposal 22, type conditions (round 2)

```
REVIEW: plan (language proposal), round 2
VERDICT: approve with debt, once the two majors are decided
```

Read this as a second opinion, not as instructions: check each finding against the spec and decide
yourself.

The revision is a real improvement. `extends` and `within` give one word per relation, so braces
stop changing meaning by position. A case is now `_ extends` its pattern, `infer` binds a part as it
is, reads and writes follow from `S["x"]`, and "exactly" has one definition. Most of round 1 is
resolved. What is left is concentrated where a type parameter appears as the operand of a condition,
and where `infer` has no form to read a part from.

Counts: 0 blocker, 2 major, 7 minor, 4 nit.

## Round 1 findings

| # | Finding | Status |
| --- | --- | --- |
| M1 | `tag("draft")` inference contradicted §8.1 | **Resolved.** It is now `Box<Status>`, with the `in` alternative stated and the settling limit made explicit. |
| M2 | Three type-match relations | **Resolved.** `case P:` is `_ extends P`, and the "refines" exception becomes the rule. |
| M3 | `infer` under fitting had no single answer | **Resolved where the subject has the pattern's form.** Still open inside trait and `any` arguments: see R2. |
| M4 | Brace meaning depended on aliases and position | **Resolved.** The keyword decides and the spelling is cosmetic. Two leftovers: recursive aliases (R4) and Rule 8's table (R3). |
| M5 | Trait field `x: Int` exact vs entry `x: Int` fitting | **Not resolved; human decision 17.** The two meanings of `x: Int` remain, so the cost stays with the reader. No new finding. |
| M6 | No semantics table per site | **Resolved** (the Rule 1 table: keys and packs not allowed). |
| M7 | `==` under-defined | **Resolved** (Rule 9 type identity; `_ == union` is an error). |
| M8 | Scope of "read-only" | **Resolved, better than suggested.** There is no read-only rule: places follow `S["x"]`. |
| m1 | `any(C)` rationale | **Resolved.** |
| m2 | Exact relation spelled three ways; `x in U` entry | **Superseded.** Entries are now conditions on `S["x"]`. The entry form missing is `within`: see R1. |
| m3 | Contextual keyword after `where` subjects | **Resolved.** |
| m4 | fmt inlining `where` | **Resolved.** |
| m5 | Defaults naming other parameters | **Resolved.** |
| m6 | Spec-change list and migration | **Resolved.** |
| m7 | `&`/`\|` mixing conditions and types | **Resolved by design.** Conditions combine with `&` and `\|` per member. Residue in R5. |
| m8 | `DataKind` implication | **Resolved** (derived covariance). |
| m9 | `T extends {}` | **Resolved.** |
| n1 | `Number` undefined | **Not resolved.** Still in Rule 6 (`case Box<_ extends Number>:`). |
| n2 | Dead exact case in the example | **Resolved.** |
| n3 | Vacuous example | **Not resolved.** The replacement `<S in Status extends Encodable>` is vacuous too: every string literal meets `Encodable` through `String` (§4.3). |
| n4 | `extends`/`in` called type operators | **Resolved.** |

## Findings

### Major

**R1. Struct-constraint entries that name a type parameter lose the body's knowledge, self-reference
and inference.** *(Root cause RC-A; partly caused by Decision 6, "type parameters alike".)*
There are three linked problems.
- **Self-reference is now forbidden.** Rule 1 says "a type bound names only earlier parameters,
  never its own". An entry is a condition, `S["next"] extends S?`, and its operand holds no trait
  and no braces at its top, so it is a type bound naming its own parameter: an error. The spec allows
  this explicitly (§8.1: `S is struct { next: S? }`; §8.2: `type Child is Link & struct { next:
  Self.Child }`), and the compiler tests use it
  (`checker/rules/disposal/explicit-ownership.test.ts`: `T is struct { next: T? }`).
- **The body learns nothing.** By Rule 2, an `extends` whose operand is a bare type parameter "is
  read as what it stands for" and split only once substituted. So `S extends { next: S? }` gives
  `s.next` no usable type, since a union holding a parameter is not known to be an `S?`. Likewise
  `fn get<V, S extends { value: V }>(s: S) -> V: s.value` is an error. Rule 2's hint is `within`,
  but entries have no `within` form. The only spelling that works is `:=`, which gives up fitting.
- **Inference is unspecified.** §8.1 says another parameter's constraint "decides" a parameter
  named in it, and today's exact entry does: `get(Item{value: 1})` gives `V = Int`. Under `:`,
  `V` has many answers (any type `Int` fits). The relation itself is not known until `V` is
  settled, because a shape would make it open. Rule 3 says a struct condition "stays a check", so
  `V` is now inferred from nothing.

*Fix (pick one):*
- **(a) Smallest change.** Read a type parameter operand as a type, which means inclusion,
  everywhere. Keep "read as what it stands for" for aliases only, which are known at declaration.
  Then `T extends P` is `T within P`, the body knows `t: P`, and entries naming parameters work and
  infer as an upper bound. The cost is that `Pair<{ x: Int }, Point3>` is refused. That contradicts
  part of Decision 6, so it is the human's call.
- **(b) Keep Decision 6.** Add a `within` entry (`x within V`). Exempt entry conditions from
  "never its own", checking them coinductively as §8.1 checks recursive structs. State that `:=`
  and `within` entries naming a parameter bound it for inference, while `:` entries don't.

Either way, add `S extends { next: S? }` and `get` to "What changes in behaviour".

**R2. `infer` has no "part standing at its position" when the subject is not of the pattern's
form.** *(Root cause RC-B.)*
Rule 6 binds `infer` to the subject's own part, which presumes the subject has `P`'s form there.
Under inclusion it often doesn't:
- `type ItemOf<C> = match C: case Iterable<infer T>: T` is the most common TypeScript-style use.
  `Iterable` is a trait, so the subject only meets an instantiation of it. With Rule 2's variance
  on trait arguments, an `Array<Int>` meets `Iterable<Int>`, `Iterable<Int?>` and more.
- `case any(Iterable<infer T>):` against `Array<Int>` is inclusion into an `any` type: several
  answers, and no part.
- A subject that is a union member against `case Box<infer V> | None` is already covered by
  §4.6's rules, which stay.

*Fix:* state that inside a trait's arguments (directly or in `any(…)`), `infer` binds the
instantiation the subject's own witness declares. §8.3's "closest" rule picks among several, and
where several have none closer, the case is an error. Everywhere else, `infer` requires the
subject's form at that position, or the case doesn't match. Add `ItemOf` to the examples.

### Minor

**R3. Rule 8's formatter table is narrower than Rule 2's "top".**
Rule 2 reads braces open at the top of an `extends` operand, including union members and `&`
parts. Rule 8 writes bare braces only "right after `extends`, as a case's whole pattern, or after
an entry's `:`". So `T extends { x: Int } | None` and `items: { n: Int }?` would be formatted with
the `struct` keyword, which marks the exact reading, though they are read open. *Fix:* phrase
Rule 8 from Rule 2, "at the top of an `extends` operand: its union members and `&` parts", and
give an example with an optional.

**R4. Recursive shape aliases after `extends` need a coinductive rule.**
`type List = struct { head: Int, tail: List? }` makes `T extends List` an open constraint whose
entry `tail: List?` holds the same constraint again, without end. The proposal doesn't say it is
checked assuming itself, as §8.1 does for recursive structs. In the body, `s.tail` is a union
holding braces, which the body knows "only as `T`", so the constraint gives nothing past `head`.
*Fix:* state the coinductive check. Note that the body learns little, or say that a recursive alias
after `extends` reads as `within` beyond its top.

**R5. §4.6's "a parameter with a struct constraint stands for neither `Never` nor a union" needs
restating.**
`T extends { x: Int } | None` now admits unions and `Never` (per member), so reduction in a generic
body (Rule 6 keeps §4.6's rule) must not treat it as a lone struct constraint. *Fix:* "a parameter
whose condition is one struct constraint, with no union". Add it to the §4.6 spec changes.

**R6. The grid puts `is` in two columns, though the text says `is` is the value-level `within`.**
`x is any(Stringable)` sits under "has at least", yet `any(Stringable)` is a type, so it is
inclusion, the same column as `x is Int`. *Fix:* put `x is any(Stringable)` under "inside". Under
"has at least", write "later: a trait name as a value pattern", which matches "Left for later".

**R7. Unreachable cases.**
A case is now fitting, so an earlier case can cover a later one: `case Box<String>:` before
`case Box<"a">:`, or `case { id: Int }:` before `case _ within struct { id: Int }:`. §11.4 warns
about a value `match` case "no value can reach". *Fix:* give a type `match` the same warning, with
the collapse exception §11.4 already has for instantiations.

**R8. Inference between parameters related by a condition, and what "the call gives" includes.**
`upcast(1)` for `fn upcast<U, T within U>(t: T) -> U`: does `T within U` give `U` the lower bound
`T`? If not, `U` is settled by nothing and the example asks for type arguments. Rule 3's limit,
"only when the call gives the parameter some other bound", also doesn't say whether an expected
type counts: `const xs: Array<Int?> = make()` with `fn make<T extends Int?>() -> Array<T>`.
*Fix:* state both. A `within`/`extends` type bound naming another parameter bounds it in both
directions, as a function type's parameter does in §8.1. The expected result is a bound (rule 2).

**R9. Proposal 12's open question 2 can reopen Rule 4.**
Rule 4 says "only a struct type meets one". Proposal 12's candidate, `A extends tuple & { [_]:
Stringable }` with `{ 0: Int }`, would make braces a product condition met by tuples, with `Int`
keys. Proposal 22 lands first and claims the grammar, so leaving this open means Rules 4 and 8 may
change after implementation. *Fix:* decide it here (recommended: braces open over both products,
`struct`/`tuple` as the kind words), or have Rule 4 say "a struct type (proposal 12 may widen this
to products)".

### Nit

- **R10.** `Number` is still undefined (Rule 6). Use `Int | Float`, or a trait that exists.
- **R11.** `<S in Status extends Encodable>` is vacuous (round-1 n3). Use a trait that some
  members fail, or a struct-member union with a struct constraint.
- **R12.** Rule 1 says `extends`/`within` are keywords "after a binder's name". In `<S in Status
  extends Encodable>` the word follows `in U`. Say "in a binder's conditions".
- **R13.** The `case _ == U` error suggests `match (T,)`. Show the case rewritten too, `case (_ ==
  U,):`, since the pattern changes with the subject.

## Root causes

- **RC-A: substitution-dependent reading of a type parameter operand** (R1). Decision 1 says
  "substitution never changes which relation is asked". Yet splitting Rule 2's table "once
  substituted" makes what `extends P` requires depend on `P`'s argument. In a body checked once,
  that can only mean "assume nothing". Aliases can be split at declaration, but parameters can't.
  Treating a parameter as a type, a set of values, restores parametricity. That is the one rule
  every peer language uses: TypeScript's `T extends U` with `U` a type parameter is assignability to
  `U`.
- **RC-B: `infer` defined by form while matching is by inclusion** (R2). Inclusion reaches
  subjects that share no form with the pattern: traits, `any`, variance. Wherever there is no form,
  `infer` needs a witness-based rule.
- **RC-C: cross-cutting rules not re-derived from the new core** (R3, R5, R6, R7). The core changed
  from "form, exact" to "conditions, fitting". Rules that encoded the old core are still phrased in
  the old terms: the formatter's positions, the lone-struct-constraint reduction rule, the grid and
  unreachable cases. Re-derive each from Rule 2 rather than patching it.
