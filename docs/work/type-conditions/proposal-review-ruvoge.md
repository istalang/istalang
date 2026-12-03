---
description: cold review of proposal 22 (type conditions) at 10d76b9fb — how a newcomer from TypeScript, Kotlin, Swift or Rust reads each form, and whether the spec stays consistent, uniform and DRY once the proposal is applied, including sections it doesn't list; read before revising proposal 22 again or writing the spec changes
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, language, spec]
---

# Review: proposal 22, type conditions (cold, at 10d76b9fb)

```
REVIEW: plan (language proposal, no code)
VERDICT: changes required — 3 major (spec text, no redesign), 7 minor, 5 nits
```

Read against `docs/spec/` as it stands (§4.1, §4.2, §4.6, §5.2, §6.3, §8.1–8.4, §10.2, §11.2,
§11.3, cheat sheet). This is a second opinion, not a ruling. Check each finding against the spec
yourself; every decision is yours.

## Major

### 1. The bare form expresses something no keyword form can (a bare union mixing a trait and a struct type)

**Principle:** one meaning per spelling; "the bare form is sugar" (Rule 1).

Rule 2 reads a bare union member by member: a trait as `extends`, any type (braces and declared
structs included) as `within`. The `extends`-operand rule reads the same members differently: a
struct type known where it is written is read *as its fields*. So:

```ista
fn f<T: Comparable | Point>(t: T)          # bare: extends Comparable, or within Point (only Point)
fn g<T extends Comparable | Point>(t: T)   # Point read as its fields: Point3 qualifies
```

`within Comparable | Point` is an error (trait under `within`), and `extends` reads `Point` open.
So `f`'s condition has **no keyword spelling**. The formatter can't write it in keyword form, and a
reader can't expand it. Braces do the same: `T: Comparable | { x: Int }`.

**Fix:** a bare union that holds a trait reads as one `extends` operand, with members read as
`extends` reads them. Then the bare form is sugar again, and this needs one sentence, not a table
row. (The root-cause section has a broader version of this fix.)

### 2. §6.3's overload clash rule makes every two `within`-bounded overloads clash

**Principle:** a section the proposal doesn't list contradicts it.

§6.3 says: "A bound decides as at a call, each function's type parameters taken as meeting whatever
the other's bounds ask of them, since a type may meet both." That fits traits. Applied to `within`,
it makes these clash:

```ista
fn f<T: Int>(a: T): ...
fn f<T: String>(a: T): ...
```

Even read as "the meet of the bounds", `Int & String` is `Never`, which Rule 2 says every
`within` admits. So disjoint `within` overloads always overlap at `Never`.

**Fix:** add §6.3 to "Spec changes". A `within` bound overlaps another only where their meet is
more than `Never`. Specificity already works through Rule 2's implication chain:
`f<T: Int>` beats `f<T: Int?>` for `f(1)`. Say so in one clause.

### 3. The spec gets no single home for conditions; the proposal spreads them over five sections

**Principle:** DRY, one home per rule; cohesion.

"Spec changes" puts the bare form, `within`, `exactly`, `and` and `_` in §8.1. It also puts
"`_` an unnamed type, `exactly`, conditions in every pattern position" in §4.6. Trait-field
entries go to §8.2, `is` as value-level `within` to §11.3, and `S[K]` under `within` entries to
§5.2. Two rules have no home at all:

- the nested-bare-by-variance reading (Rule 2), used by binder operands (`T within Box<Int?>`)
  and by patterns (`case Box<Int?>:`);
- the grid (Rule 6), which states value-level relations inside the type-`match` rule.

Once applied, `_`, `exactly` and the bare reading would each be stated twice (§8.1 and §4.6), and
§8.1 is already the spec's largest file (21 K).

**Fix:** add one section, §8.5 "Type conditions" (or one block in §8.1), as the only home for:

- the four relations and `exactly`'s definition (Rule 9);
- the bare reading, top and nested;
- `&` / `and` / `|`;
- `_`;
- implication;
- "what a body knows".

§4.6 (a case is a condition with its subject left out), §5.2, §8.2 (associated types, trait
fields), `where` and §11.3 each state only what is local to them, and link to it.

## Minor

### 4. Sections the proposal doesn't list that state the old rules

Besides §6.3 (Major 2), applying the listed changes leaves these stating the old forms or old
meaning:

- **§8.3:**
  - "joined by `&` as after `is` (§8.1)";
  - "`T is (A & B)` are errors";
  - "its values pass where `T is Notifier` is expected".
- **§10.2:** `op_add<T is Stringable>`, `op_index<S is struct { [_] is FormNode }, …>`.
- **§10.5:** `Group.make<S is struct { [_] is Node }>`.
- **§11.2:** field loops over "a struct constraint's `[_]` entry". The loop key as a member
  parameter is listed only under §5.2.
- **§11.3:** the rest pattern's "`struct { [_] is C }`". §11.3 is listed only for value `is`.
- **§14, §16, §20:** examples with `is` bounds (`delegate<R is Encodable & Decodable>`,
  `WeakRef<T is Disposable>`, `Queue<T is Sendable>`). "§19 every std declaration" doesn't cover
  them.
- **Shape spelling (Rule 8):** after it, every bare `{ … }` shape in the spec's examples is
  non-canonical: §4.6 `type List = { head: Int, tail: List? }`, §5.2's examples, §6.3
  `fn f(p: { x: Int, y: Int })`, §8.1 `fn f<T>(p: { x: T, y: T })`.

**Fix:** list them under "Spec changes", or say "every `is` bound and every shape example in the
spec" once.

### 5. "Struct type" means two things, and the spec's word "shape" disappears

**Principle:** one name per concept.

- Rule 2's `extends` column: "a struct type known where it is written (braces, a declared struct,
  an alias of either)". Here declared structs are included.
- Rule 2's `within` column and Rule 4: "the struct type … admits only struct types written in
  braces, never a declared struct". Here only shapes are meant.

§5.2 calls the second "an anonymous struct type", whose *shape* it is, and §6.3 and §8.1 say
"shape" throughout. Once applied, the spec would have shape, anonymous struct type, struct type
and braces for one concept, plus "struct type" overloaded.

**Fix:** use "shape" (the spec's word) for the anonymous one, and "struct type" for both kinds.
"Braces" is a spelling, not a concept.

### 6. Identity has three spellings; `where` refuses the form its cited peers use

**Principle:** no double standards.

Type identity is `exactly` in a condition, `==` in `where`, and `exactly` again in the grid. The
reason given (`where` relates two computed types "as an expression relates two values") doesn't
hold: `where` also takes `X extends C` and `X within U`, which are not expression syntax.

Also, Rule 9 says identity is not "each within the other" (two spellings of one set differ). So
`==` on types would not mean what `==` on values means, which is equality of the thing denoted.

The same paragraph cites Rust, Swift, Kotlin and C#. All four write `where T: Bound`, but `where`
here has no bare form. (Raised in rounds 4 and 5 and still open. A TypeScript or Rust developer's
first `where K.Key: Comparable` is an error.)

**Fix:** make `where` "a written subject + Rule 1's condition". Then:

- `where A.Key exactly B.Key`
- `where K.Key: Comparable`
- `where keyof(A) exactly keyof(B)`

`where` then needs no grammar of its own. It is the mirror of a case, which is a condition with
the subject left out. That removes Rule 7's "its own grammar" bullet and its justification.

### 7. "`is` is the value-level `within`" is not true as stated, and the grid adds an untracked pattern

- The grid's `x is struct { id: Int }` ("refuses a Point3") is not a pattern today. §11.3 type
  patterns are "a bare type name", and §11.3 is listed only for the slogan.
- `x is Box` matches every `Box<…>` (§11.3: "a generic one by its bare name whatever its type
  arguments"). Against an `any` value, or a type parameter's value, a type pattern can't name a
  generic type at all. `within Box` is not a condition. So `is` is a membership test with its own
  naming rules, not `within`.

**Fix:** drop the shape example from the grid, or add "shape type patterns" to §11.3's changes.
Phrase it as "a type pattern tests membership, as `within` does for types", which §11.3 already
says ("a test is membership").

### 8. §4.6's "a pattern is a type" goes, and a condition at a constrained position is unspecified

§4.6 says: "A pattern is a type, so its type arguments meet their parameters' constraints, and a
variable standing at a constrained parameter meets that parameter's constraints." With conditions
in every pattern position (Rule 6), a pattern is no longer a type. Take
`struct Field<T: Encodable>` and `case Field<Comparable>:`. Either:

- the condition must imply `Encodable` (an error here), or
- the case tests `Encodable` and `Comparable` together.

The proposal says neither, and §4.6's change list doesn't name this sentence.

**Fix:** a position's condition joins its parameter's constraints, as `infer` already does
("beside any it is written with"). Say so where conditions get their home (Major 3).

### 9. The proposal's first example triggers its own warning

Line 56 of the proposal, `case struct { x: Int, y: _ }: "x inside Int, y anything"`, is "a bare
struct type holding `infer` or `_` in a case": a warning, by Rule 6. A newcomer's first example
shouldn't warn.

**Fix:** write `case within struct { x: Int, y: _ }:`, or drop the line.

### 10. `T["price"]` over a trait field indexes outside `keyof(T)`; consider dropping it

Rule 4 makes `T["price"]` the type of a readable member, a getter included, while
`keyof(T)`, mapped types and loops stay over stored fields. That ends §5.2's invariant that
`S[K]` is defined for `K` in `keyof(S)`, which proposal 12's `where` facts build on
(`Y[I]` for `I in keyof(X)`).

The opaque `S["x"]` exists to make writes safe (`s.title = t.title`), and trait fields are
read-only.

**Fix (smaller):** reading a trait field gives its bound, `Int`, and `T["x"]` stays a
struct-constraint and stored-field form. Less spec text, and no indexed type outside `keyof`.
Return to it only if a caller needs `T["price"]` precisely.

### 11. `_` inside a nominal argument of a binder condition: what the body names, and unions

`T within Cell<_>` "takes every `Cell`". The body names a field's part as `T["y"]`, but the
proposal doesn't say how it names `Cell`'s argument. It also doesn't say whether
`Cell<Int> | Cell<String>`, which is within no single `Cell<Y>` with `Cell` invariant, meets the
condition, even though `within` admits unions.

**Fix:** state both. The simplest answer: the body knows the part only through `infer` (unnamed
means unusable), and a union meets it member by member, as Rule 2 meets union conditions.

## Intuitiveness for a newcomer (TS, Kotlin, Swift, Rust)

They will predict correctly:

- `T: Comparable`;
- `T extends { price: Float }`;
- `case extends { id: infer K }:` (TypeScript's open test);
- `<U, T: U>` (Kotlin);
- `S in Status` for TypeScript's mapped-key users;
- `and` (already a reserved word).

The formatter's split, with bare braces where the meaning is open as in TypeScript and
`struct { … }` where it is closed, is a good use of spelling. The surprises, ranked:

### 12. `T: Point` and `T: { x: Int, y: Int }` are closed (minor, intuitiveness)

Kotlin's `<T : Point>` takes subclasses, and TypeScript's `T extends { x: number }` is open. Here
both read `within`, so they take that type or a narrower instance. The proposal hints only for a
non-generic declared struct. Bare braces get no hint.

Also, a plain parameter `p: { x: Int, y: Int }` takes a `Pixel` (§5.2, nominal to shape), but
`<T: { x: Int, y: Int }>` refuses `f<Pixel>`. Inference hides this at most calls (rule 4 settles on
the shape and converts), so it shows only when type arguments are written.

**Fix:** at minimum, give the hint for every bare struct type at a binder's top. See the root
causes for the alternative.

### 13. `in` and `within` are near-synonyms (minor)

`<S in Status>` and `<S within Status>` read the same in English. Nothing in the words says "one
member" versus "any subset". Kotlin users also read `in` as contravariance (`Box<in Status>`,
which the proposal acknowledges).

**Fix (diagnostics, since the words were decided):**

- a union given for an `in` parameter suggests `within`;
- a `within` parameter used as a value (`fn d<S within Status>() -> String: S`) or in an
  exhaustive literal `match` suggests `in`.

### 14. Assignments and literals newcomers write by habit (nits; make sure the diagnostics say the fix)

- `s.price = 0` under `S extends { price: Int }` is an error. TypeScript allows it, unsoundly. The
  error should suggest `price: exactly Int`.
- `tag("draft")` for `fn tag<T: Status>(s: T) -> Box<T>` gives `Box<Status>`. TypeScript keeps
  `"draft"` when the bound is a literal union, which is the reason people write that bound. This was
  decided (Decision 3), but it's the single likeliest "bug report" from TypeScript users, so the
  hover or error should point at `S in Status`.

### 15. Colon asymmetry between binders and entries (nit)

An entry writes `x: extends C`, but a binder writes `T extends C`, and `T: extends C` is not in the
grammar. Someone who learned entries first will write `<T: extends Comparable>`.

**Fix:** a targeted error with a fix-it, `T extends C`.

## Nits

16. **Same-relation `and` versus `&`.** "Two conditions of one relation are one condition joined
    by `&`". This doesn't say whether `T within A and within B` is an error or a synonym the
    formatter rewrites. Pick one; an error suggesting `&` is simplest.
17. **Contextual words "after `case`".** In a value `match`, `case within:` binds a variable named
    `within` (§11.3: camelCase binds). Say "after a type `match`'s `case`".
18. **Bare `struct` as a binder condition** (`S: struct`) is not in the bare table. §5.2's examples
    use `S is struct` today. Say whether it is accepted or an error suggesting `extends struct`.
19. **A parameter named only in `where`** (`fn w<T>() where T extends Encodable`) passes §8.1's
    "named somewhere other than its own declaration" rule. Inline it would be an error. Count a
    `where` condition whose subject is the parameter as its own declaration.
20. **`infer V: X` inside an entry** reads as a chain of colons, as in `struct { id: infer K: Int }`.
    Consider having the formatter write the keyword form after `infer`.

## Root causes

- **The bare form is defined by "what X is" in a list, not by the relations.** That is why
  Major 1 exists and why Rule 2 needs a hint for `T: Point`, Rule 6 a warning for
  `case struct { id: infer K }:`, and Rule 8 a hint "where the habit fails". All three are patches
  over one reading: a bare struct type at a condition's top reads closed, while every peer reads it
  open.

  A one-line definition would remove all three: **"bare `X` reads `extends X` wherever `extends`
  accepts `X` (a trait, a struct type known where it is written, a union holding one), and
  `within X` otherwise"**, with nested positions read by variance as now. Then:

  - `T: Point` is Point's fields (Kotlin and TypeScript);
  - `meta: { id: Int }` is open (TypeScript);
  - `case { id: infer K }:` is TypeScript's test;
  - Major 1 disappears;
  - the closed form is written `within struct { … }`.

  The cost is that a bare struct type reads open at a condition's top and closed nested
  (`Box<Point>`). This reverses part of Decision 21, so it is the human's call. It is offered
  because it deletes three rules instead of adding a fourth.
- **Keyword forms that the formatter never writes.** The formatter rewrites `extends C` (trait)
  and `within U` to the bare form, so in formatted code `within` appears only before `and` or
  nested. If `and` could join bare conditions (`T: Int? and Comparable`), the top-level keyword
  forms would be accepted input only, and the spec could present one canonical form per relation.
  Consider it, or at least state the canonical form once, in the conditions section (Major 3).
- **Entries became `within` by default,** and that costs a cluster of rules:

  - `exactly` for every write;
  - the opaque `S["x"]`;
  - Rule 3's "`let` decided by use" with its write-back exception;
  - `T["x"]` over getters (Minor 10);
  - a migration that must judge each entry.

  It was decided (5) and it is sound. When the spec is written, keep these rules together under
  one heading, "writing through an entry", so the reason for each stays visible.
- **The change list is written by rule, not by section,** which is how §6.3, §8.3, §10.x, §11.x
  and the examples were missed (Majors 2–3, Minor 4). Before the spec edit, grep the spec for
  `is [A-Z]`, `is struct`, `[_] is` and `{ ` in type positions.

## Architecture doc

Not changed by the proposal text. When the plan exists, `docs/arch/architecture.md`'s format row
(`formatCheckedModule(tree, checkedFacts)`) should name the operand-kind fact (trait or type) among
the checked facts.

## Debt filed

None: this is a review before code. Nothing is tracked yet.
