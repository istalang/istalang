---
description: third cold review of proposal 22 (type conditions) at 9c94e13bc (or across relations, spelling policy, covariant results, braces at type roots) — status of the second review's findings, new findings ranked by severity, root causes; read before revising proposal 22 again or writing its spec changes
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, shapes, language, spec]
---

# Review: proposal 22, type conditions (cold, round 3, at 9c94e13bc)

```
REVIEW: plan (language proposal, no code)
VERDICT: changes required — 1 major, 4 minor, 3 nits
```

This is a second witness, not a ruling: check each finding against the proposal and the spec
yourself and decide.

Round 2's two majors are settled. Covariant results is now one general witness rule, and trait
`x: T` is kept by the human's decision 4. The spelling policy fixed the arbitrary errors. One new
problem outweighs the rest: the two brace exceptions bring back the context-dependent braces that
round 1's M3 removed, and the new "shortest form" policy makes the formatter prefer them.

## Status of the second review (`proposal-review-done-2.md`)

| # | Finding | Status |
| --- | --- | --- |
| M1 | Trait `x: T` kept as a second getter spelling | **Open by decision 4**. The text now contradicts itself (new minor 3) |
| M2 | Getter results by inclusion, other requirements exact | **Fixed**: every requirement's result is met by inclusion, and §8.2 is listed |
| m1 | No policy for redundant spellings | **Fixed**: a policy in Rule 3, decision 30, with §8.5 as its home. Leftover errors in new minor 2 |
| m2 | `extends`'s `\|` error suggested a wrong form | **Fixed** by `or` (`T: None or extends Point`). `or` brings its own gap (new minor 1) |
| m3 | Spec sites unlisted (brace types, `keyof({})`, bare `struct`, §4.2) | **Fixed**, with a grep checklist |
| m4 | fmt keeps `within` after `infer V` | **Fixed**: the special case is gone and the chained colon is uniform. The headline example still isn't canonical (nit 1) |
| m5 | `T: Point` admits only `Point` | **Fixed**: hint added, `move` dropped |
| m6 | Annotated fields in struct → shape | **Fixed**: "annotations play no part" |
| n1 | `T: _` accepted only to be dropped | **Fixed** by the policy |
| n2 | Never-only check only for `within` | **Fixed**: generalized |
| n3 | `Self` member's conversion | **Fixed** |
| n4 | Headline `where` example | **Open**, tied to decision 21 |

## Major

### 1. The brace exceptions make braces mean a type again, by context, and fmt prefers that spelling

*Principle: one shape per concept; meaning set by spelling, not context (Rule 1's own reason); no
double standards.*

Rule 1 now has braces be a struct type when they hold a mapped member or stand at the root of a
`within`/`exactly` operand. The same text gets a different kind from a word before it or a member
inside it:

```ista
fn f<T: { id: Int }>        # a shape: any struct storing id
fn f<T within { id: Int }>  # the anonymous struct type: only exact-field anonymous structs
shape S { meta: { id: Int } }         # a nested shape
shape S { meta: within { id: Int } }  # within the struct type; same as meta: struct { id: Int }
```

1. **It surprises the reader the bare/keyword pairing is meant to help.** Everywhere else, the
   keyword names the relation and the operand keeps its kind: `T: X` is `T <keyword> X`. Here the
   keyword changes the operand's kind. A TypeScript reader seeing `within { id: Int }` reads "inside
   the set of things with an `id`", which is the open test. In round 2 that text was an error that
   explained itself.
2. **The table contradicts itself.** Rule 3's first row puts "a shape (named or braces)" under
   `within` → error "a condition". The second row puts "braces, at the root" under `within` → a
   struct type.
3. **The stated reason applies everywhere, so the exception isn't principled.** "Since those
   keywords take only a type" is equally true of `keyof(…)`, `in`, a parameter type and
   `Array<…>`. Yet `keyof({})`, `S in { … }`, `p: { x: Int }` and `Array<{ x: Int }>` stay errors.
   Rule 1 rejects braces-as-type in those positions because the same text "would read two ways".
   That is exactly what the exception now does.
4. **The "shortest form" policy makes fmt write the context-dependent form.** It already rewrites
   `exactly struct { … }` to `exactly { … }`. Counting characters, `T within { x: Int }` is shorter
   than the bare `T: struct { x: Int }`, so fmt would rewrite every `T: struct { … }` in the proposal
   (Rule 3, Rule 5, What changes) into the keyword form. That contradicts "a keyword stays only where
   it says what the bare form doesn't" and decision 23 ("writes the bare form"). Inclusion in an
   anonymous struct type now has three spellings: `struct { … }`, `within { … }` and
   `within struct { … }`.
5. **The mapped-type exception makes a reader scan inside the braces to learn their kind.**
   `{ [F in keyof(S)]: S[F]? }` is a type and `{ [_]: Int }` a shape, and they differ only inside.

**Fix:** drop both exceptions. Braces are always a shape, and every struct type, mapped ones
included, is written `struct { … }`. `within { … }` and `exactly { … }` become the "a condition"
error with fix-it `struct { … }`, which Rule 3's table already gives. State fmt's target as "the bare
form where one exists, else the keyword form", not "shortest", and keep decision 23 as its one
statement. The cost is the keyword `struct` in exact cases and mapped aliases (a few dozen corpus
lines, mechanical in the migration already planned). Braces then have one meaning everywhere, which
was the point of round 1's M3.

## Minor

### 1. `or` and `and` have no stated precedence, and `or` isn't tied to the union-condition rules

`T: None or extends Point and Comparable` reads either as `(None or extends Point) and Comparable` or
as `None or (extends Point and Comparable)`. Rule 2 doesn't say which, or whether parentheses group
conditions. Rule 3's "union condition" rules (member by member, one subject member per shape,
narrowing in a body) are written for `|`. Only "`or`, like `|`, is met member by member" links them,
so narrowing under `or` is inferred, not stated.
**Fix:** one line in Rule 2: `and` binds tighter than `or`, as for `Bool` (§10.3), and parentheses
group. Define "a union condition" as one joined by `|` or `or`, so Rule 3's bullets cover both.

### 2. Some redundant spellings are still errors under a policy that says they're rewritten

Decision 30: "every spelling with one reading … is accepted; `ista fmt` rewrites". These still have
one reading and are errors:

| Spelling | Rule | Has one reading |
| --- | --- | --- |
| `case _ extends C:` | Rule 7: error suggesting `case extends C:` | the subject extends `C` |
| `in U and within V` | Rule 2: error suggesting the narrower union | one member of `U` that's within `V` |
| `exactly A or exactly B` | Rule 2: "`in` and `exactly` take no `or`" | `T` is `A` or `B`, which is `in A \| B` for non-unions |
| `exactly T and Comparable` | Rule 2: "stands alone, … redundant" (error or rewrite unstated) | `exactly T` when `T` meets `Comparable` |

**Fix:** apply the policy: rewrite each (the last two to `in A | B` and `exactly T`, with an error
only where the parts contradict), or name these as exceptions next to the policy, as trait `x: T`
is named.

### 3. Trait `x: T` contradicts two other statements of the proposal

Decision 4 keeps it, and Rule 3 names it as the policy's one exception. But:
- the policy's criterion is "a spelling … a reader can't misread", and the proposal itself says
  trait `x: T` "reads as a field";
- the Migration's closing line says "nothing old is kept or warned about: an old spelling either
  means its new meaning or is an error", while the bullet above it keeps trait fields "with no
  change".

**Fix:** if the decision stands, the Migration line says "except trait `x: T` (Rule 3)", and the
policy's criterion says the exception is accepted despite reading as a field. That is one sentence
each. The alternative remains round 2's: an error with a fix-it.

### 4. The spelling rule is stated twice, differently

Decision 23 says fmt "writes the bare form wherever it reads the same"; decision 30 and Rule 3 say
"the shortest form of exactly the same meaning". They diverge (major 1, point 4).
**Fix:** one statement in Rule 3; decisions 23 and 30 merge, with "bare, else keyword" as the
criterion.

## Nits

1. The opening example's `case Box<infer V within String>:` isn't canonical: fmt writes
   `infer V: String`. With major 1 fixed, `case within { id: Int }:` becomes `case struct { id: Int }:`.
2. Several lines in Rule 1 (the trait bullet), Rule 2 (contextual words), Rule 7 (first bullet), the
   §4.2 change and the Implementation notes' rename bullet exceed the file's wrap width; the
   `docs/arch/` list ends in a dangling "They".
3. `S in { … }` isn't covered: `in` takes a type, yet it isn't in the brace exception, so it is
   presumably the shape error. With major 1's fix this needs no words; without it, say so.

## Root causes

1. **"Shortest" chosen as the canonical form instead of "one spelling per kind."** Both brace
   exceptions and fmt's preference for `exactly { … }` save the word `struct`. A character count is
   a weak tie-breaker against meaning-by-spelling, which this proposal already paid to establish.
   Decide canonical forms by structure (bare, else keyword; braces = shape), never length.
2. **Each convenience is added as a local exception, then justified locally.** The reason given for
   the braces exception ("takes only a type") would undo Rule 1 if applied at its other sites. The
   reason for keeping trait `x: T` contradicts the policy's criterion and the Migration's "no users"
   line. A new exception should be checked against the rule it exempts from, at every site the
   reason covers.
3. **New connectives without their grammar.** `or` arrived with its meaning but without precedence,
   grouping or a link to the union-condition rules. A new operator needs its precedence row (§4.2
   already has one for types) in the same change.
