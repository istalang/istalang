---
description: second cold review of proposal 22 (type conditions) at c6077a927, after the three-kinds rewrite (struct → shape → trait, traits require getters) — status of the first review's findings, new findings ranked by severity, root causes; read before revising proposal 22 again or writing its spec changes
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, shapes, traits, language, spec]
---

# Review: proposal 22, type conditions (cold, round 2, at c6077a927)

```
REVIEW: plan (language proposal, no code)
VERDICT: changes required — 3 major, 5 minor, 3 nits; no redesign
```

Checked against `docs/spec/`, the proposal's diff since 10d76b9fb, proposal 12's open questions, and
the compiler and `docs/reuse/` vocabulary. This is a second opinion, not a ruling. Check each finding
against the spec yourself; every decision is yours.

## Status of the first review (`proposal-review-ruvoge.md`)

| # | Finding | Status |
| --- | --- | --- |
| 1 | A bare union mixing a trait and a struct type has no keyword form | **Fixed.** A struct-type member of a bare union is an error (Rule 3) |
| 2 | §6.3's clash rule makes every `within` overload clash | **Fixed** (Rule 3 "Overloads"; §6.3 listed) |
| 3 | No single spec home for conditions | **Fixed** (§8.5 "Type conditions", §8.6 "Shapes") |
| 4 | Unlisted sections state the old forms | **Fixed** for `is` bounds and examples. The trait-field rewrite brings new ones (N3 below) |
| 5 | "Struct type" means two things; "shape" disappears | **Fixed** for "struct type". "Shape" now means something else and collides (N2) |
| 6 | Identity has three spellings; `where` refuses `:` | **Deferred** to proposal 12 open question 3. The arguments are recorded there |
| 7 | "`is` is value-level `within`" over-claims | **Fixed** (the grid now says "tests membership", and the shape pattern is dropped) |
| 8 | "A pattern is a type" goes; condition at a constrained position | **Fixed** (Rule 7: the condition joins the parameter's constraints) |
| 9 | The first example triggers its own warning | **Fixed** (the warning is gone; bare braces are an error) |
| 10 | `T["price"]` over trait fields indexes outside `keyof` | **Fixed** (indexing is stored-only, and traits have no fields) |
| 11 | `_` in a nominal argument: what the body names, unions | **Fixed** (Rule 2) |
| 12 | `T: Point` and `T: {…}` are closed | **Fixed.** They are now an error naming both fixes, which beats either guess |
| 13 | `in` / `within` near-synonyms | **Fixed** (Rule 6 diagnostics) |
| 14 | `s.price = 0` and `tag("draft")` diagnostics | **Fixed** (Rule 4, Rule 5) |
| 15 | `<T: extends C>` | **Fixed** (an error suggesting `T extends C`) |
| 16 | Same-relation `and` versus `&` | **Fixed** (an error suggesting `&`) |
| 17 | Contextual words after a value `match`'s `case` | **Fixed** |
| 18 | Bare `struct` on a binder | **Fixed** (bare table: the shape of any struct) |
| 19 | A parameter named only in `where` | **Fixed** |
| 20 | `infer V: X` chains colons | **Fixed** (the formatter writes the keyword after `infer`) |
| RC | Bare struct type reading closed; keyword forms never written | **Fixed** (bare struct type is an error; `and` joins bare conditions) |

## Major

### N1. `any(C)` is said to meet its own shapes, but only a struct type meets a shape

**Principle:** consistency; one definition per relation.

Rule 1 says a shape is "met by a struct type storing the fields … never a union". Shapes are
the stored-field home: `keyof`, `S[K]`, spreads and writes rely on the subject being a struct type.

Rule 3 contradicts this: "`any(C)` meets its own traits **and shapes** (§8.3), so both admit it".
So `any(Priced)` would meet the shape `Priced`:

```ista
shape Priced { price: Float }
fn bump<S: Priced>(s: &S): s.price = s.price      # S is a struct type: S["price"], writes, keyof
bump<any(Priced)>(&x)                             # Rule 3: admitted. Rule 1: refused (no struct type)
```

`any(Priced)` is a trait object over the getter requirements the shape converts to (Rule 1). It has
no stored `price`, no `keyof` and no `S["price"]`.

**Fix:** `any(S)` meets the trait `S` converts to, never `S` itself. Rule 3's bullet then reads
"`T extends C` and `T within any(C)` both stay **for a trait**". For a shape, `T: any(S)` and
`T extends S` admit different types, and that is the point of the two kinds.

### N2. "Shape" is repurposed while the spec, compiler and reuse index use it for anonymous struct types

**Principle:** one name per concept (no double standards); local reasoning.

The proposal makes "shape" the open-fields condition. Its only rename instruction is §5.2's
"'shape' … is renamed 'anonymous struct type' throughout". But the old meaning is everywhere:

- **Spec:** about 59 uses in 19 files outside the new §8.6. Examples:
  - §4.1 "converted into its equal shape";
  - §4.6 "An alias of a shape names it";
  - §6.3 "converts a struct's value into its shape", "splits a tuple or shape";
  - §8.1 "A struct's fields fill a shape";
  - §8.2 "A shape (§5.2) has no module";
  - §10.2 "the shape of its fields";
  - §11.3, §11.4, §13.1, §19.2, and others.

  "Throughout", placed under §5.2, reads as §5.2 only.
- **Compiler:**
  - `shapeType` builds an anonymous struct type;
  - `Fitting.shapeOf` and `Layouts.nominalShapeOf` give a nominal struct's anonymous twin;
  - the `Fit` kind `'shape'` is the nominal-to-anonymous conversion;
  - `infer.ts` matches with `{ kind: 'shape' }`.

  The implementation notes rename `StructConstraintModel` to "the shape record" next to all of
  these, so the checker would have two unrelated "shape"s.
- **`docs/reuse/`:** about 27 lines, 19 in `types-and-fitting.md` ("build a shape (an anonymous
  struct type …) → `shapeType`").

Until all three are renamed, every reader has to work out which "shape" a sentence means. In
§5.2's "Nominal to shape" ("a struct declaration's value fits where a shape is expected"), the old
meaning would now read as a falsehood: a shape is no type.

**Fix:** either one of these:

- **Keep the word, and rename the old meaning everywhere in the same change.** List the spec
  sections, the compiler identifiers (`shapeType` → `anonymousStructType`, `Fit` `'shape'` →
  `'anonymous'`, `shapeOf` → `anonymousOf`, …) and the reuse lines in "Spec changes" and the
  implementation notes.
- **Pick another word for the new kind.** This is cheaper, since the old meaning is the
  entrenched one. "Fields" would read naturally, as in `fields Priced { price: Float }` and
  `T: fields { … }`, though that is the human's call.

### N3. Getter-requirement results: exact or `within`? Rule 5's implication needs `within`

**Principle:** correctness. "Checked once" (§8.1: "using a generic function never reports an error
inside its body") depends on the implication chain.

Rule 5 says "a shape member implies the getter requirement it converts to". Rule 3 says a shape
implies "a trait whose every [getter] one of its members implies". So a body bounded by a shape may
pass its parameter where the converted trait is required:

```ista
shape Priced { price: Int }                        # member: S["price"] within Int
trait HasPrice { fn get price(self: Self) -> Int }
fn show<T: HasPrice>(t: T): …
fn f<S: Priced>(s: S): show(s)                     # accepted by implication
f(struct{price: 1})                                # meets Priced: the field is 1, within Int
```

The getter requirement is "met by … a stored field of its name and type, the rule §8.2 gives trait
fields today", and §8.2 says "of the same name and type". If that means exact, `struct{price: 1}`
doesn't meet `HasPrice`. Then `f`'s body, already checked, fails at this instantiation. The same
question decides whether `any(Priced)` takes `struct{price: 1}` (N1).

**Fix:** state once, in §8.5, that a getter requirement's result is met by inclusion: a getter or
stored field whose type is within the required one. That is what a readable member allows, since it
is never written. Implication and `any(Priced)` then follow from it. If function requirements in
general stay exact, say that getters are the exception, and why.

## Minor

### N4. The trait-field rewrite contradicts sections it doesn't list

Commit c6077a927 makes trait fields into getter requirements. "Spec changes" lists only §8.2 for
this. These sentences would then be false:

- **§5.2, Getters, "What it is":** "A trait's requirement … is never one [a getter]: a trait requires
  a field instead, which a getter meets (§8.2)". Now a trait's requirement *is* written
  `fn get label(self: Self) -> String`.
- **§5.2, "Never stored":** "a trait's field requirement, which code only reads, is met by a getter
  too".
- **§8.2:**
  - the intro, "a named set of functions, and optionally fields";
  - the `Never` bullet, "A required field is read off a value, so it is met";
  - the front-matter description, "required fields".
- **§8.3:**
  - Variance: "their results, its required fields, which an `any` value only gives";
  - Calls: "A field a trait requires is read the same way and can't be written";
  - Object safety: "no field it requires is built from `Self`". This now falls under the receiver
    rule, since a getter takes `Self` only as its receiver, so the clause is redundant.

**Fix:** add these to "Spec changes" under §5.2, §8.2 and §8.3.

### N5. The proposal still speaks of trait fields in three places

The same late change left stale wording, which contradicts "traits have no fields" (Rule 1):

- Rule 3, "A union never meets a shape": "meets a trait **with the field** `x: Int`".
- Rule 3, Implication: "a trait **whose every field** one of its members implies".
- What changes in behaviour, row "`S extends { x: Int }` given `Point3 | Pixel`": "a trait **with
  the field** `x: Int` accepts it".

**Fix:** "a trait requiring the getter `x: Int`" / "whose every getter requirement".

### N6. A trait cannot spell what a shape converts to, and peers write interface fields as fields

**Principles:** DRY (one spelling per meaning); intuitiveness.

Rule 1's conversion table says a shape member `x: U` *is*, as a trait, the getter requirement
`fn get x(self: Self) -> U`. So `x: U` already has a defined trait meaning, but writing it inside a
`trait` is an error (What changes, `trait Priced { price: Int }`). The getter requirement is met by
a stored field anyway, so the only effect of the ban is a longer spelling.

Kotlin (`val x: Int`), Swift (`var x: Int { get }`) and TypeScript (`x: number`) all write an
interface's readable property as a field. Only Rust writes `fn x(&self) -> i32`. So a newcomer's
first `trait Named { name: String }` is an error. The migration also has to rewrite about 71 test
strings and 10 corpus lines.

**Fix:** let a trait's `x: U` be the getter requirement, by the same conversion Rule 1 already
defines, and let the formatter keep it. "Stored fields have one home, shapes" stays true, because
the member means "readable", as it does after the conversion. If the human keeps the ban (Decision 2),
the error should say why: "a trait has no stored fields; for a readable member write
`fn get x(self: Self) -> U`, for a stored one use a shape".

### N7. A shape's type parameters: variance and `gives` / `takes` are unspecified

Rule 2's binder table lists shapes among the declarations taking type parameters, and Rule 3 says
"trait **and shape** arguments follow variance". But §8.1's variance list is unchanged. It derives
variance for structs and enums, writes it for extern structs, and says "a function's, a trait's and
an alias's type parameters take neither". Shapes are in none of these. A trait's parameter variance
is derived from its requirements (§8.3); a shape's isn't derived from anything yet.

```ista
shape Holder<T> { item: T }                  # covariant (a `within` member)? T exactly-bound?
shape Sink<T> { put: exactly fn(T) -> Unit } # contravariant?
```

**Fix:** in §8.6, derive a shape's variance from its members, as a trait's is from its requirements.
A `within` member is covariant in what it names. An `exactly` member, or any member read as its own
type, is invariant. Say whether `gives` and `takes` may be written; this review suggests not, as for
traits.

### N8. `any(Point)` is not "a Point"

`any(Point)` converts the struct type to its shape and then to a trait (Rule 1). It is "any type with
getters, or stored fields, `x` and `y`", so a `Point3`, or a type with `get x` and `get y`, is
inside it. Swift and Rust allow only protocols after `any` / `dyn`. A newcomer reading `any(Point)`
predicts "a boxed `Point`", and code matching on it with `case Point as p` can't be exhaustive.

**Fix:** make `any(` followed by a struct type an error suggesting the type itself, or a named
shape, so the open meaning is always spelled as a shape. The chain stays useful for shapes
(`any(Priced)`) and for implication. `any({ x: Int })` is already read as a shape (braces after
`any(`), so it is unaffected.

## Nits

- **N9.** `T extends {}` is an error suggesting `T extends struct`, but `T extends shape {}` means
  the same set and isn't mentioned. Make both the same error, or say `shape {}` is accepted.
- **N10.** The spec's own example `trait Shape { fn area(self: Self) -> Float, type Measure }` (§8.2
  Members) and the proposal's `<S in Shape and Comparable>` now sit beside the keyword `shape`.
  Rename them in the examples (`Figure`, `Polygon`).
- **N11.** "Spec changes" puts Rule 9 (brace spelling) in §5.2, but its table also spells shapes
  (`{ … }` after `extends`). Rule 1's "how braces take their kind" goes to §8.5. One brace rule would
  then have two homes. Put Rule 9 in §8.5 beside it, and have §5.2 link to it.

## Intuitiveness, briefly

The three kinds are learnable. TypeScript users map shape to an object type used as a bound, and
Rust users map trait to trait. The error on bare struct types (Rule 3) is the right call: it teaches
both readings at the moment of the mistake. The remaining costs are:

- a type needing both fields and methods takes two declarations (`T extends Keyed & Priced`), where
  TypeScript or Kotlin write one interface;
- the trait-field spelling (N6);
- `any(Point)` (N8).

## Root causes

- **A late rule change applied by rule, not by grep.** Last round's misses were stale `is` bounds;
  this round's are the trait-field rewrite (N4, N5) and the repurposed word (N2). The same check
  before the spec edit catches all of them: grep the spec, `src/` and `docs/reuse/` for
  `field`/`fields` near `trait`, and for `shape`. List every hit in "Spec changes" or the
  implementation notes.
- **The struct → shape → trait chain is stated as a table of conversions, not as one relation.**
  Each step's admission rule is written separately. That lets Rule 3 say `any(C)` meets a shape
  (N1), and leaves getter results unsettled (N3). Define it once in §8.5:

  - the shape → trait conversion yields getter requirements, met by inclusion;
  - `any(X)` is a trait object over that conversion;
  - every claim about what meets what (implication, `any`, unions) follows from these two.

  That removes the separate statements, which is where the contradictions came from.
- **Naming a new concept without checking the existing glossary.** "Shape" was free in the
  proposal's head but not in the spec, the compiler or the reuse index (N2). A vocabulary check
  (spec, `src/`, `docs/reuse/`) belongs before a decision record names a kind.

## Architecture doc

The proposal now says the format row names the operand-kind fact (trait, shape or type). That is
still accurate as planned. If N2 renames compiler identifiers, `docs/reuse/types-and-fitting.md`
changes in the same commit.

## Debt filed

None: this is a review before code. Nothing is tracked yet.
