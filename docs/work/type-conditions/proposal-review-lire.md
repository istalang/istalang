---
description: cold review of proposal 22 (type conditions) at bfd3cc9a6 — newcomer intuitiveness (TypeScript, Kotlin, Swift, Rust), consistency, one-way-per-problem and DRY across the proposal and the spec as it would read once applied; findings ranked by severity, root causes; read before revising proposal 22 again or writing its spec changes
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, shapes, language, spec]
---

# Review: proposal 22, type conditions (cold, at bfd3cc9a6)

```
REVIEW: plan (language proposal, no code)
VERDICT: approve with changes — 1 major, 3 minor, 5 nits
```

This is a second witness, not a ruling. Check each finding against the proposal and the spec
yourself, and decide.

The proposal checks out against `docs/spec/`:

- the `shape` rename checklist (`grep -w shape`) covers every spec file that uses the word;
- §8.1's constraints, member parameters and "checked once" rules are either restated or kept
  "as in the spec";
- §4.2's meet agrees with the "only `Never`" error, since `struct { x } & struct { y }` is `Never`
  under exact width;
- the last round's open items are fixed: `in`/`exactly` take no `or`, the rewrite criterion is
  "met by the same subjects", and the grep now includes `->` and `{ [`.

What remains is one site left outside the grammar, and some wording that contradicts itself.

## Major

### M1. `where` is the one site where the bare form is "not decided", yet the spec gains `where` now

*Principles: one way per problem, the same at every site (Decision 10, 11); no double standards.*

Rule 2's site table, Rule 3 ("the bare form reads by what `X` is, **never by the site**") and
Decision 11 ("the same at every site") all say a condition is read independently of where it
stands. Rule 8 then adds `where` to the spec (Spec changes, §8.1) with keyword forms only. It leaves
"whether `where` also takes the bare form" open until proposal 12 is restated, which comes after
this proposal lands. So the spec as applied has:

```ista
fn show<K: Keyed>(k: K) -> String where K.Key extends Comparable:   # valid
fn show<K: Keyed>(k: K) -> String where K.Key: Comparable:          # undecided: error? accepted?
trait Keyed { type Key: Comparable }                                # the same condition, bare
```

A Rust or Swift developer writes the second line first, since that is their `where` syntax.
Nothing about `where` makes the bare form harder:

- its reading depends only on `X`, which Rule 3 already settles;
- the formatter already moves inline-expressible `where` conditions into the bare form, so the bare
  form is the canonical spelling one step away.

The genuinely open question is identity between computed subjects. Proposal 12's
`keyof(A) == keyof(B)` asks whether that is spelled `==` or `exactly`. That question has nothing to
do with the bare form.

**Fix:** state that `where` takes Rule 2's condition in full after its subject, bare form included.
Add `where` as a row of Rule 2's site table. Leave only "identity between two computed subjects,
`==` or `exactly`" to proposal 12's open question 3, and narrow Decision 21 and Left for later to
match.

## Minor

### m1. `extends Point` opens only the top level, but the proposal says "as TypeScript reads it" and "looks through fields"

*Principles: readability, where normative text must not promise more than the rule gives;
one meaning per phrase.*

Rule 1 converts a struct type to a shape with "its fields, each read through `within`: `extends
Point` is `extends { x: Int, y: Int }`, as TypeScript reads it". Read through `within`, a field of
a struct type stays closed:

```ista
struct Line { a: Point, b: Point }
struct Seg  { a: Point3, b: Point3 }
fn len<L extends Line>(l: L) -> Float        # extends { a: Point, b: Point }: a within Point
len(Seg{…})                                  # refused; TypeScript's `L extends Line` accepts it
```

Rule 3's heading "`extends` looks through fields, never into type arguments" makes it worse. A
reader takes "looks through fields" to mean recursively. The rule is one level.

**Fix (recommended):** keep one level, which keeps `a: Point` meaning `within Point` everywhere.

- Replace "as TypeScript reads it" with "one level: a field of a struct type stays that type;
  `{ a: extends Point, b: extends Point }` opens it".
- Rename Rule 3's heading to "`extends` opens a struct type's own fields, never its fields' types
  or type arguments".

The alternative, a recursive conversion, would give `a: Point` two meanings by context. I don't
recommend it.

### m2. "Member" names four things, and the proposal itself falls back to "entry"

*Principles: one representation per meaning, no punning (AGENTS.md); readability.*

In one rule, "member" means a union's member, a union condition's member, a shape's field condition
and, through "member parameter", `in`. §8.2 adds a trait's members. The worst sentences are in
Rule 3:

> each member of the subject meets one of its members, and each shape among them is met by one
> member of the subject at most

> A field every member of a union condition names reads as the union of their members, and a
> literal test on it narrows to the members whose entry admits the literal

In the second sentence, "their members" could be union members or field conditions. "Whose entry"
shows that the author needed a second word and reached for the spec's existing one: §8.1 calls a
struct constraint's `name: T` an **entry**.

**Fix:** keep "entry" for a shape's field conditions, as §8.1 does today. Reserve "member" for
unions, union conditions and `in`. In practice:

- rename Rule 5 to "Shape entries";
- write "an entry `x: U`" in Rule 1's conversion table;
- write "`[_]` entry" throughout.

That is a mechanical substitution, and it removes the rename churn from §8.1 → §8.6.

### m3. Rule 1 calls `Array<{ x: Int }>` an error; Rule 3 makes `Box<{ id: Int }>` a valid condition

*Principle: one rule in one place, not contradicted by a later example.*

Rule 1: "A shape is no type: `p: Priced`, …, `keyof({})` and `Array<{ x: Int }>` are errors".
Rule 3 (nested bare types): "`Box<{ id: Int }>` [is] a `Box` of a struct with `id`". Rule 3
(`extends` bullet): "`T: Box<{ x: Int }>` [asks] for a `Box` of some struct with `x`". The Rule 1
error applies only where a type must stand, but the sentence lists it unqualified, one line before
the clause that says so.

**Fix:** write "`p: Array<{ x: Int }>`" in Rule 1's list. The `p:` makes it the type position the
error is about.

## Nits

1. **Rule 2, "`and` and `or` join keyword forms".** Its own example joins a bare part
   (`S in Status and Comparable`), and Rule 3 accepts `T: A and B` of bare parts. Write "join
   conditions, bare or keyword", as the bullet's first sentence already says.
2. **A binder's `:` before a keyword.** Rule 3 rewrites `<T: extends C>` to `<T: C>` but doesn't say
   what `<T: extends Point>` or `<T: in Status>` become, where no bare form exists. The site table
   implies `T extends Point` and `T in Status`. Say so: the binder's `:` before a keyword goes,
   unlike a member's, which belongs to the field.
3. **Rule 7, unreachable cases.** In "with its exception for cases that collapse in one
   instantiation: `case Box<"a">:` after `case Box<String>:`", the example after the colon reads as
   the exception, but it is the warned case. Put the example before "with its exception".
4. **Rule 3, "a parameter with only traits, which a union and `Never` meet".** Neither meets every
   trait. §8.2 refuses `Never` a static requirement and refuses a union a trait that isn't
   object-safe. Write "which a union or `Never` may meet".
5. **Rule 2's "what a condition does where" table.** It says a condition is "not allowed" on a
   mapped-type key, yet the key is written `[F in keyof(S)]`, an `in` condition (Rule 6). Write "no
   condition beyond its `in`".
   - In the same rule's spellings paragraph, the property test is stated twice (lines 245 and 253).
     Keep one.

## Intuitiveness, for a newcomer

Predicted readings where Istalang differs from the developer's home language. Every one of these is
decided, and each has a diagnostic or hint. Listed so the spec's examples lead with them:

| Writes | Expects (from) | Gets | Mitigation |
| --- | --- | --- | --- |
| `fn tag<T extends Status>` | TS's literal-union idiom | error, suggesting `T: Status` | named error |
| `tag("draft")` under `T: Status` | `T = "draft"` (TS) | `Box<Status>` | hint to `S in Status` |
| `s.price = 0.0` under `{ price: Float }` | writable (TS, Kotlin) | error | suggests `exactly Float` |
| `f(itemOrOrder)` under `S: { id: Int }` | accepted (TS) | refused: a union never meets a shape | **none stated**: say it suggests `any({ id: Int })` or a trait |
| `T: Point` | open (TS) / closed (Kotlin, Swift) | closed | hint: `T extends Point` |
| `L extends Line` with nested struct fields | deep (TS) | one level | m1 |
| `where K.Key: Comparable` | valid (Rust, Swift) | undecided | M1 |
| `case Box<in Status>:` | use-site variance (Kotlin, C#) | one member | stated in Rule 6 |

The struct type, shape and trait split reads well from the token alone. `{ … }`,
`struct { … }`, `exactly struct { … }` and `infer` each say what they are, and that is the
proposal's strongest result.

## Root causes

1. **Deferring a question the proposal's own principle already answers.** "Never by the site" makes
   every new site inherit the grammar. Leaving `where` undecided reopens a closed question and,
   since this proposal lands first, ships a temporary second grammar. When a principle is stated
   as site-independent, check each deferred site against it before deferring. Defer only what the
   principle doesn't settle, here the identity spelling.
2. **Peer-language analogies placed in normative sentences.** "As TypeScript reads it" and "looks
   through fields" promise TypeScript's deep structural reading. The rule is one level. An analogy
   inside a rule becomes part of the rule for the reader. Keep analogies in rationale bullets, and
   scope them, for example "as TypeScript reads one level".
3. **Vocabulary not fixed before the rules were written.** "Member" was reused for the new entity,
   and the old word "entry" was dropped, so the densest rules (union conditions) now need context
   to parse. §8.5 should open with a short fixed vocabulary that every later section uses:
   - subject;
   - operand;
   - part, of a bare form;
   - member, of a union;
   - entry, of a shape.

## Architecture doc

No change: the rename step already lists `docs/arch/`.

## Debt filed

None: this is a review before code.
