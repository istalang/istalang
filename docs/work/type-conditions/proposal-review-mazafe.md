---
description: cold language-design review of proposal 22 (type conditions), third round on the revision at ba5e79819 — status of each second-round finding, new findings ranked by severity, root causes; read before revising proposal 22 again or planning its implementation
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [review, proposal, type-conditions, generics, language]
---

# Review: proposal 22, type conditions (round 3)

REVIEW: plan (language proposal, no code)
VERDICT: changes required (small: one major and six minors, all text-level)

Checked against `docs/spec/`, proposal 12 (open question 2) and the corpus. This is a second
witness, not a ruling. Check each finding against the spec yourself; the decision on each one is
yours.

Counts: 0 blockers, 1 major, 6 minor, 3 nits.

The revision closes almost all of round 2:
- The grammar slot is fixed (`[in U | within U] [and extends C]`).
- Union conditions now narrow.
- Trait fields now read as entries.
- The implication chain, the witness choice, the treatment of `Never` and unions, and the examples
  are all settled.

What remains has one main source. `S["x"]` under `:` and `T within U` are opaque types that have
an upper bound. The spec already has rules for another narrow type with a bound, the literal type
(`let` widening, falling back to the base). Those rules aren't applied to the new opaque types
yet (R1).

## Round-2 findings: status

| # | Finding | Status |
| --- | --- | --- |
| 1 | `within` can't take a trait inline; no `within` entry | **Resolved** (Rule 1's form; the `x within struct { … }` entry). The entry set now has two spellings for some conditions (new 3) |
| 2 | Union and `?` conditions give the body nothing | **Resolved** ("What a body knows"). Which literal tests narrow is open (new 5) |
| 3 | Trait field `price: Int` is exact, inline entry fits | **Resolved** (decision 17 reversed: `Self["price"] within Int`). The form of such entries is open (new 6) |
| 4 | What a body knows from `extends P` with `P` a parameter or alias | **Resolved by construction.** `extends` takes only traits and braces; parameters and aliases are types |
| 5 | Implication chain unstated | **Resolved** (Rule 2). It has no step from `within` to `extends` (new 2) |
| 6 | Rule 8's table vs Rule 2's "top" | **Resolved** |
| 7 | Repeated `infer` variables | **Resolved** (identical part) |
| 8 | Witness choice; trait-parameter covariance | **Resolved** for conditions. For `infer` the closest-one rule has no target (new 4) |
| 9 | `Never` and unions under a single braces condition | **Resolved** (per member; "stands for neither" kept for `in`) |
| 10 | "Has at least" wrong for types | **Resolved** (`extends` no longer takes a type) |
| 11 | Tuple seam with proposal 12 | **Resolved** (Rule 4 leaves the door open; a tuple is a type, so it isn't an `extends` operand) |
| 12 | `within` a meet of braces is `Never`-only | **Resolved** (an error with a hint). One of the proposal's own examples now triggers it (new 7) |
| 13 | Spreads and literals missing from reads and writes | **Resolved** |
| 14 | Examples (`Number`, bare braces in `keep`) | **Resolved** |
| 15 | Grammar edges | **Partly.** `== T` and `where T == Int` are settled; `gives`/`takes` and `...` are still missing from the form (new 8) |
| 16 | Parentheses around braces | **Resolved** (an error) |
| 17 | "Never rebuilds" vs §8.1 conversions | **Resolved** (per-instantiation conversion) |
| 18 | Rule 8's churn for a reader cue | **Kept**, with its cost now stated ("The cost"). This is the human's call |

## Major

### 1. A `let` from an open entry can't be reassigned, and the migration rule misses it

Rule 4 types `s.price` under `price: Int` as the opaque `S["price"]`, read as an `Int`. §7.1 widens
an uninitialized `let` only from a literal type to its base, or from a sendable function type to
the plain one. `S["price"]` is neither, so the local keeps the opaque type:

```ista
fn bump<S extends { price: Int }>(s: S) -> Int:
    let p = s.price        # S["price"]
    p = p + 1              # refused: an Int is not an S["price"]
    p
```

This compiles in the spec today, where the entry is exact. The migration rule keeps `:` unless code
writes the field or needs the exact type, and a `let` initialized from the field isn't on that
list. So the mechanical migration turns working code into errors.

Accumulators, clamps and "start from the first item" loops all initialize from a field. That makes
this the most common body pattern over an open record. TypeScript has the same error
(`S["price"]` is not assignable from `number`) and is widely disliked for it. Kotlin and Swift
users have no counterpart and will read it as a bug.

**Fix.** One sentence in Rule 4 and §7.1:
- A `let` widens an opaque entry type to its bound (`S["price"]` to `Int`), as it widens a literal
  type to its base. The bound is the type the entry reads as, so nothing is lost.
- The migration list then needs no new item.

## Minor

### 2. A `within`-bounded value can't reach a trait-bounded callee

Rule 2's chain has no step from `within` to `extends`, and Rule 3 keeps `extends` a check that
never steers inference. So a call infers the callee's parameter as `T` itself, and the check then
fails:

```ista
fn top<T within Int>(xs: Array<T>) -> Int?: max(xs)   # max<X extends Comparable>
# X = T (from the lower bound), then `T extends Comparable` isn't implied: refused
```

Kotlin solves `T <: X, X : Comparable<X>` with `X = Int` and accepts the call. Here the body must
first copy `xs` into an `Array<Int>` by hand, though Rule 2 promises it can read a `T` as an
`Int`.

**Fix.** Reuse the fallback Rule 3 already uses for literals (`tag("draft")`: the literal gives its
base, which the bound refuses, so inference moves to the bound). Where a lower bound `T within U`
fails a callee's condition, inference tries `U`, with the conversion inserted per instantiation as
Rule 2 says. Say so in Rule 3. It is the same widening as new 1 (R1). Avoid the alternative,
"`within U` implies `extends C` when `U` meets `C`": it is false for traits that take `Self`, since
`"draft"` doesn't meet `Addable<"draft">`.

### 3. Entries have two spellings for exactness and two for inclusion

The entry forms are now `x: C` (short form), `x within U`, `x in U` and `x := T`. An entry is "a
condition whose subject is `S["x"]`", so the keywords come from Rule 1, except exactness: an entry
writes `:=`, while `where` and a case write `==`. And `x within Int` is allowed by the same logic
that allows `x within struct { … }`, yet it duplicates `x: Int`.

```ista
S extends { a := Int, b within Status, c: Int, d within Int }   # `c` and `d` are one condition
where A.Key == Int                                              # exact, spelled differently
```

The proposal's own rationale for `:=` ("no peer language has both") argued for a second short form
next to `:`. That made sense before entries took keywords. Now they do, so `:=` is a second
spelling of `==` (No double standards).

**Fix.** Use one rule: an entry is `name` followed by a Rule 1 condition (`extends`, `within`,
`in`, `==`), and `:` is its only short form, read as Rule 2 reads what is written. Then:
- `x == Int` replaces `x := Int`.
- `ista fmt` writes `x within T` as `x: T` wherever the short form reads the same (every type but
  braces), as it already does for `case _ within T:`.

If `:=` stays for its TypeScript-like look, state that it is `==` and that `x == T` is not
accepted, so there is only one way.

### 4. `infer` through a trait's arguments cites a rule that needs a target

Rule 6 resolves `case Iterable<infer T>:` by "§8.3's closest-one rule picking among several". §8.3's
rule picks, among instantiations that stand for a requested one, "the one each other stands for":
the closest to the target. `infer` has no target. Read literally, the rule:
- picks the widest declared instantiation, against the bullet's own "the most precise one"; or
- counts every instantiation that variance derives, which has no closest one (`Iterable<Int>`,
  `Iterable<Int?>`, `Iterable<any(…)>`, …).

**Fix.** Say that `infer` binds among the instantiations the subject's own functions declare
(§8.2, "only with its own functions"), not the ones variance derives. The one picked is the one
standing for every other, i.e. the most precise, and two with none standing for the other are an
error.

### 5. "A literal pattern" doesn't say whose literal

"What a body knows" narrows a union condition by "`is none`, `?.`, `??`, a literal pattern". The
case users will write is a discriminant field, TypeScript's discriminated union:

```ista
fn area<S extends { kind: "circle", r: Float } | { kind: "rect", w: Float, h: Float }>(s: S) -> Float:
    if s.kind == "circle": 3.14 * s.r * s.r      # does `s` narrow by its field?
```

Under `:`, `kind: "circle"` is `S["kind"] within "circle"`, so the members are disjoint, and the
narrowing is sound. But the text reads as the value's own literal (`t is 0`).

**Fix.** State which tests narrow:
- the value's own `none`, literal and type tests; and
- a test of a field whose entry is a literal type in each member, or say this is left for later.

Either answer is fine; leaving it unstated isn't, because it decides whether the headline TS
pattern works.

### 6. Trait fields as entries: which forms, and what `Self["x"]` is without a struct

Rule 4 reads `trait Priced { price: Int }` as `Self["price"] within Int` and calls a trait with
fields "the named form of an open set of fields". Three things are unstated:
- **Which entry forms a trait takes.** Is `price := Int` allowed in a trait? It gives no write,
  since trait fields stay read-only because of `any`, but it would give exactness. Can it take
  `x in Status`, `x within struct { … }`, `[_] …`?
- **What `Self["price"]` is** when `Self` meets the trait through a getter: an enum, a primitive or
  a shared struct's handle (§8.2). §5.2 defines `S[K]` only for structs. Can `T["price"]` be written
  in a signature for `T extends Priced`?
- **"Named form" is partial.** A writable constraint (`{ price := Float }` for `reset`) and the
  "only a struct type" restriction can't be named at all, so five functions sharing one writable
  constraint repeat it five times (DRY).

**Fix.**
- Name the forms a trait field takes (`:` and `in` look like enough).
- Define `T["x"]` for a trait field as the type of the readable member, a getter's result included.
- Change "named form" to "the named form of a read-only open set of fields", and list naming a
  writable constraint under Left for later.

### 7. Rule 2's `&` example is the `Never` error the same rule defines

"`T within Int? & Status`" illustrates `&` inside `within`. `Status` is `"draft" | "sent" |
"failed"`, which shares no value with `Int?`, so the meet is `Never`. That is the "operand is
`Never` though not written so" error stated four bullets below.

**Fix.** Use a meet that isn't empty, such as `T within Status & ("draft" | "sent")`, or
`T within any(Stringable) & any(Encodable)` if `any` meets are allowed.

## Nits

### 8. Carried: Rule 1's form still lacks `gives`/`takes` and `...`

The form `Name [in U | within U] [and extends C] [= D]` is presented as every binder's. Prefix it
with `[gives | takes]` (§8.1), and state that `...A` takes no condition, which Rule 1's table
already says.

### 9. "`|` inside one relation" vs `extends { x: Int } | None`

Rule 2 says `&` and `|` work "inside one relation", then lets an `extends` union hold a type read as
`within`. The exception is needed (there is no `or`), but the opening sentence should say it is
true for `&` only.

### 10. The hint for `extends` before a shape alias

With `type Pt = struct { x: Int }`, `T extends Pt` gets "a type: `T within Pt`", the exact shape.
A user writing `extends` before a shape alias almost always wanted the open form. The hint should
also offer `T extends { x: Int }`, or a trait with that field.

## Root causes

**R1. Opaque types with an upper bound don't share the literal type's widening (new 1, 2).** A
literal type is a narrow type whose base is its bound. The spec widens it in a `let`, in a join,
and when inference falls back to the base (Rule 3's `tag("draft")`). `S["x"]` under `:` and a
parameter `T within U` are the same kind of thing: a narrow type, read as its bound. They get none
of that, so each place a body handles them needs its own patch. One rule, "a type within a bound
widens to it wherever a literal type widens to its base", fixes both findings and adds no new
machinery.

**R2. Entries kept their own spelling after becoming conditions (new 3, 6).** Rule 4 now defines
an entry as a condition on `S["x"]`, which is exactly what a `where` condition is with its subject
abbreviated. Its spellings (`:=`, and a `within` beside an equal `:`) come from before that
definition. Take Rule 1's words verbatim and keep `:` as the one short form. Then the set of forms
a trait field takes follows by restriction, not by enumeration.

**R3. Rules borrowed from the spec assume an input the new construct lacks (new 4, 5).** §8.3's
closest-one rule assumes a requested instantiation, and the spec's literal narrowing assumes a
concrete union. `infer` has no target, and a constrained union has no declared members. Each
borrowed rule needs one line restating it for the new input, rather than a citation.
