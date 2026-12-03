---
description: cold review of proposal 22 (type conditions) at c6077a927 (three kinds, shapes stored-only, traits require getters) — newcomer intuitiveness (TypeScript, Kotlin, Swift, Rust), consistency, one-way-per-problem and DRY across the proposal and the spec as it would read once applied, including sections the proposal doesn't list; read before revising proposal 22 again or writing its spec changes
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, shapes, language, spec]
---

# Review: proposal 22, type conditions (cold, at c6077a927)

```
REVIEW: plan (language proposal, no code)
VERDICT: changes required — 3 major (one contradicts the proposal's own examples), 7 minor, 4 nits
```

This is a second witness, not a ruling: check each finding against the proposal and spec yourself and
decide. Where a fix would reopen a human decision, it says so.

## Major

### 1. "Struct type" is undefined for declared generic, shared and extern structs; the proposal's own examples break its bare-form table

*Principle: one representation per meaning; local reasoning.*

Rule 3's bare table makes "a struct type (declared, `struct { … }`, an alias of one)" an error at the
top of a bare condition. `struct Box<T> { v: T }` is declared (Rule 5 says so), so by the table:

```ista
case Box<infer V within String>: V     # opening example — a bare declared struct: error
case Box<String>:                       # Rule 7, behaviour table — error
case Pair<infer T, T>:                  # Rule 7 — error
case Field<infer T>: T                  # §4.6's DataOf, the spec's flagship example — error
fn f<T: Box<Int>>                       # Kotlin's everyday `T : Box<Int>` — error
fn f<T: Array<Int?>>                    # Array is an extern struct: unspecified
```

Yet Rule 3 says `case Box<Int?>:` "matches what `case within Box<Int?>:` does", i.e. the author reads a
bare generic struct as `within`. Separately, `extends Inbox<Int>` (a shared struct) or `extends Array<Int>`
converts to a shape that the type itself can't meet (Rule 1: shapes are not met by shared or extern
structs), and `any(Lease)` yields getter requirements a shared-struct handle can't meet (its fields are
read with `->`, never `.`, §5.4).

**Fix (recommended):** define the category once in §8.5. The fields-vs-type ambiguity exists only for
*structural* struct types (braces and aliases of them): a declared struct is nominal, so every peer but
TypeScript reads its bare name as "this type or a narrower instance". So: a declared struct, generic or
not, shared or extern, reads bare as `within`; only braces are ambiguous (and finding 3 removes that too);
`extends` / `any(…)` of a shared or extern struct is an error ("its fields aren't read with `.`").
This reopens Decision 8 for `T: Point`; if the human keeps `T: Point` an error, the rule must say it
covers `Box<String>` and every example above becomes `case within Box<…>:` — which shows its cost.

### 2. `any(C)` "meets its own traits and shapes" contradicts Rule 1; `p: Priced` suggests a non-equivalent fix

*Principle: no double standards; one meaning per word.*

Rule 3 ("`T extends C` and `T within any(C)` both stay") says `any(C)` meets its own shapes. Rule 1 says a
shape is met only by a struct type storing the fields, "never a union", and that wherever a shape is
required "the subject is a struct type" — so `keyof`, `S[K]`, field loops, spreads and writes apply. An
`any` stores nothing; `fn f<S: Priced>(s: S)` given an `any(Priced)` would allow `keyof(S)` over a value
with no stored fields.

Second face of the same gap: `p: Priced` is an error "suggesting `any(Priced)` or a type parameter", as if
equivalent. They aren't: `any(Priced)` is the converted *trait* (getters, unions member by member,
primitives with a getter `price`), `S: Priced` the stored shape. A newcomer taking the first suggestion
gets a different set of admitted types and loses writes and keys silently.

**Fix:** state once that `any(X)` with `X` a shape or struct type is `any` of the converted trait and meets
that trait, never the shape. The `p: Priced` error suggests the type parameter first and labels
`any(Priced)` "read-only, any type with a getter `price`".

### 3. Braces take their kind from the surrounding keyword; five spellings for two concepts

*Principle: one way per problem, one shape per concept; step back — reformulate instead of adding cases.*

Today's spellings:

| Concept | Spellings |
| --- | --- |
| inline shape | `{ … }` after `extends` / `any(`, `shape { … }` anywhere, bare `struct` (the empty one) |
| struct type | `struct { … }`, `{ … }` after `within`/`exactly`/in a type argument/a parameter's type |

Every awkward rule in Rule 3 and Rule 9 follows from bare braces changing kind by context:

- the bare-table error row for braces (`T: { id: Int }`, `meta: { id: Int }`, `case { id: infer K }:`);
- the `|` exception in `extends` (`T extends { x: Int } | None`, an operand mixing a type and a condition),
  needed only because the bare union `T: { x: Int } | None` hits the braces error;
- two canonical candidates for one condition: `S extends { price: exactly Float }` (Rule 9: braces after
  `extends` written `{ … }`) and `S: shape { price: exactly Float }` (Rule 3: fmt writes the bare form
  where it reads the same) — the opening example uses the first;
- `p: { price: Float }` is a valid exact type while `p: Priced`, with the same member, is "a shape is no
  type" — the TypeScript reader's `interface` vs type-literal intuition breaks in both directions.

**Fix:** let the spelling decide. `{ … }` is always a shape, `struct { … }` always a struct type; a bare
`{ … }` in a type position is the same error as `p: Priced`. Then bare `T: { id: Int }` reads `extends`
(the TypeScript reading, no ambiguity left), the error row and the `|` exception go (the union row
already reads per member), inline `shape { … }` goes (keep `shape Name` declarations), and Rule 9 shrinks
to "a struct type is `struct { … }`". Migration is unchanged: Rule 9 already has fmt write
`struct { … }` at every type-position brace. Reopens part of Decisions 1 and 8; the payoff is deleting
three rules. (Bare `struct` meaning "any struct" — a shape spelled with the struct-type keyword — is a
lesser pun; with this fix `{}` is naturally the empty shape. Pick one of the two; the proposal's
TypeScript-`{}` worry can be a hint rather than an error.)

## Minor

### 1. Whether to join with `&` or `and` depends on operand kinds the bare form hides; mixed bare `&` is unspecified

*Principle: local reasoning; one way per problem.*

`T: Comparable & Stringable` is required (two `extends`), `T: Comparable and Stringable` an error;
`T: U and Comparable` required, `T: U & Comparable` unspecified (no bare-table row for `&`; as a type,
`U & Comparable` isn't one). The writer must resolve each name to choose the joiner — exactly what the
bare form is meant to spare them. Rust writes `T: A + B` without caring.
**Fix:** a bare `X & Y` reads per part, as the union row already does for `|`; `and` is then needed
only between keyword forms of different relations (`in Status and Comparable`). One sentence in §8.5.

### 2. Trait fields → getters: spec sections left contradicting, not in the change list

*Principle: DRY; single source of truth.*

- §5.2 Getters, "What it is": "A trait's requirement … is never [a getter]: a trait requires a field
  instead" — the opposite of `fn get label(self: Self) -> String` in a trait.
- §5.2 "Never stored": "a trait's field requirement … is met by a getter too".
- §5.4: "a shared struct meets a trait's field requirement only through a getter". Rule 1's "met by …
  a stored field of its name" must keep excluding a handle's fields (`x->f`); the proposal doesn't say.
- §10.2 Keyed members: "meets no trait's field requirement".
- §8.3: Variance ("its required fields"), Calls ("a field a trait requires is read the same way"),
  Object safety ("no field it requires is built from `Self`").
- §8.2 `Never` bullet: "A required field is read off a value".

**Fix:** one rule in §8.2 — "a getter requirement is met by a getter or by a field read with `.`" —
which also covers the shared-struct and keyed-read exclusions; the other sections drop their own copies
and link. Add §5.4, §8.3's three bullets and §10.2 to the change list.

### 3. Renaming "shape" touches ~19 spec files, most unlisted; one silently changes meaning

The proposal renames §5.2's "shape" to "anonymous struct type" "throughout", but the word appears in
§3.1, §3.2, §4.1, §4.2, §4.6, §5.4, §5.5, §6.2, §6.3, §8.1, §8.2, §10.2, §10.5, §11.1, §11.3, §11.4,
§13.1, §19.2. The risky one: §8.2 Coherence, "A shape (§5.2) has no module, so it meets a trait through
functions declared in the trait's module…" — left unrenamed it now claims shapes meet traits by
functions, contradicting Rule 1 (shapes need no witness module). **Fix:** list every file in "Spec
changes"; `grep -w shape` is the checklist.

### 4. `exactly` on a parameter: two contradictory sentences

Rule 2 (line ~120): "`exactly` stands alone … and on a parameter it belongs on that parameter's own
binder." Rule 2 later: "`exactly` on a type parameter … is an error suggesting the type itself." The
first reads as permission, the second forbids. **Fix:** delete the first clause; "stands alone,
beside a known type any other condition being redundant" is the whole rule.

### 5. Shapes' type-parameter variance and `infer` through a shape are undefined

Rule 3 "Trait and shape arguments follow variance" and Rule 7 "`infer` … inside a trait's or shape's
arguments … among the instantiations the subject's own declarations give" — a shape is structural, so
it has no declared instantiations, and nothing says how a shape parameter's variance derives.
**Fix:** a shape's parameter varies as its members use it (as a struct's does by fields: `within`
gives, `exactly` invariant, `extends C<T>` as `C` varies); `infer` in a shape's arguments binds
through its members, as `extends { id: infer K }` does.

### 6. Struct → shape conversion ignores visibility and annotations

`extends Point` outside `Point`'s module, where `Point` has `_id`, yields a member naming a field the
code can't name (§5.2 field-name visibility); `any(Point)` a getter requirement `_id`. §5.2's
nominal-to-shape conversion also excludes annotated fields; Rule 1 doesn't say whether `extends`
does. **Fix:** one sentence in §8.5: a struct type's shape holds the fields visible where it is
written (or: an inaccessible field is an error at the conversion).

### 7. `where` left undecided while the proposal claims one grammar at every site

The headline example uses `where K.Key extends Comparable`; Rule 8 leaves the bare form and the identity
spelling to proposal 12. Rule 2's "the same condition follows every subject" already answers both:
`where K.Key: Comparable` reads by Rule 3, identity is `exactly`. Leaving `keyof(A) == keyof(B)`
beside `exactly` elsewhere is two spellings of identity. A human decision (17); raised as a question.

## Newcomer surprises (decided; noted, no change asked)

- `fn tag<T: Status>(s: T) -> Box<T>`, `tag("draft")` gives `Box<Status>`; TypeScript gives `"draft"`
  under a literal-union bound. The hint toward `in` is the right mitigation.
- `in` now has four meanings (value containment, one member, mapped key, `for K in`), beside `within`.
  Kotlin/C# readers see use-site variance in `Box<in Status>`; the diagnostics carry it.
- `shape Priced { price: Float }` refuses `s.price = 0.0`; Kotlin/Swift/TypeScript readers expect a
  write. Sound and explained (Rule 5); the error's `exactly` suggestion matters.
- `T within struct { x: Int, y: Int }` refuses `Pixel`, while a parameter `p: struct { x: Int, y: Int }`
  accepts it by §5.2's conversion. Inclusion vs fit is right; the refusal's message should name the
  conversion (`extends { … }` or the parameter form).
- `any(Point)` holds non-`Point`s with getters `x`, `y`; a reader predicts nominal or an error.

## Nits

1. Non-canonical examples: `S extends { next: within S? }` (Rules 2, 5, behaviour table) — `S` is a
   parameter, so bare `next: S?` reads the same and fmt would rewrite it; Rule 1 writes `next: Self?`,
   Rule 5 `within Self?`. Use the canonical form everywhere.
2. Forms that exist only to be rewritten: `T: _` (fmt drops it) and `infer V: X` (fmt always writes the
   keyword). Either reject them or drop the fmt special cases.
3. §2.2's "Sixteen more words" count changes (`extends`, `within`, `exactly`, `shape`, and `where`).
4. Within the proposal, "a struct type after `extends` is its shape" is stated three times (Rule 1
   table, Rule 3 table, Rule 3 `|` paragraph) and the braces' kind three times (Rules 1, 3, 9). §8.5
   should hold each once, as the spec-changes section intends.

## Root causes

1. **Kind decided by context, not by spelling.** Braces, struct-type names and `|` operands change
   meaning with the keyword around them, so the bare form needs error rows, `extends` needs a union
   exception, and fmt has two canonical candidates. When the spelling carries the kind (major 3), the
   bare form reads every operand by its own declaration — the principle the proposal already states
   for names ("a name is a trait, a shape or a type by its declaration") — extended to braces.
2. **"Struct type" lumps structural and nominal types.** Anonymous struct types and declared (generic,
   shared, extern) structs relate to shapes differently, but the proposal uses one category, and its
   examples silently assume the nominal reading (major 1). One definition in §8.5 settles major 1, the
   shared/extern conversion and minor 6.
3. **Meeting rules restated per site instead of derived from two predicates.** "Stores field `f`"
   (shapes) and "reads `f` with `.`" (getter requirements) would make each site — `any`, unions, shared
   structs, keyed reads, `Never` — a one-line consequence; today each is stated or omitted separately
   (major 2, minor 2).
