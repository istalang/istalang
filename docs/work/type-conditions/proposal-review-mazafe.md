---
description: cold language-design review of proposal 22 (type conditions), second round on the revised proposal — status of each first-round finding, new findings ranked by severity, root causes; read before revising proposal 22 again or planning its implementation
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [review, proposal, type-conditions, generics, language]
---

# Review: proposal 22, type conditions (round 2)

REVIEW: plan (language proposal, no code)
VERDICT: changes required (no blockers; the three majors are text-level fixes)

Read against `docs/spec/` (main), `git diff main exit-outcomes -- docs/spec`, proposal 12 (with
open question 2) and the corpus. This is a second witness, not a ruling: check each finding against
the spec yourself, and the decision on each one is yours.

Counts: 0 blockers, 3 major, 9 minor, 6 nits.

The revision fixes the structural problem from round 1. The keyword now decides the relation
(`extends` or `within`), names are read as what they stand for, and a case is `_ extends` its
pattern. Struct-constraint entries are conditions on `S["x"]`. With those changes, most of round 1
reduces to the rules themselves. What remains is mostly about what a **body** may assume when a
condition's operand isn't known yet, and one slot in the grammar.

## Round-1 findings: status

| # | Finding | Status |
| --- | --- | --- |
| 1 | Braces "through aliases" break substitution | **Resolved.** The keyword decides, and names are read as what they stand for. What a body assumes from `extends P` is open (new 4) |
| 2 | `case X:` flips between form and fits | **Resolved** (`case P` is `_ extends P`). Repeated `infer` variables are open (new 7) |
| 3 | `:` has three meanings; fits/exact have two spellings | **Partly.** Entries are now `extends`/`==` on `S["x"]`, and "exactly" has one definition. Trait fields still read `:` exactly (new 3) |
| 4 | "Read-only" too strict and under-specified | **Resolved** through `S["x"]`. Spreads and literals are unlisted (new 13) |
| 5 | Trait fields and entries are two homes for field requirements | **Declined** (decision 17); carried as new 3 |
| 6 | Keyword convention reversed against proposal 12 | **Owned:** moved to proposal 12's open question 2. The candidate there conflicts with Rule 4 (new 11) |
| 7 | One grammar but no table of meanings | **Resolved** (Rule 1's table) |
| 8 | A bound makes defaults unreachable | **Resolved** (Rule 3's limit) |
| 9 | Trait arguments stay exact | **Resolved** (variance). Witness choice is open (new 8) |
| 10 | What a type bound may name | **Resolved.** Classifying `extends P` is open (new 4) |
| 11 | Optional or union nests of an open constraint | **Partly.** They can be written now, but a body can't use them (new 2), and unions under a single braces condition are unstated (new 9) |
| 12 | Gaps in exact matching | **Resolved** (`_ == T` anywhere; a union operand is an error) |
| 13 | `==` defined as mutual `extends` | **Resolved** (type identity, Rule 9) |
| 14 | `where` loose ends | **Resolved** |
| 15 | What a case's type knows | **Resolved** |
| 16 | Entry forms under-specified | **Resolved.** No `within` entry exists (new 1) |
| 17 | Meet rule for mixed `:`/`:=` | **Resolved** |
| 18 | `{}` contradiction in Rule 8 | **Resolved** |
| 19 | Kind bound hidden in the implementation notes | **Resolved** (Rule 1) |
| 20 | Examples break the rules | **Mostly.** `Number` survives in Rule 6 (new 14) |
| 21 | `extends any(C)` trap | **Resolved** (a hint, and the inference difference is stated) |
| 22 | `S in U extends T` with a type | **Resolved** (an error) |
| 23 | Parentheses around braces | **Open** (new 16) |

## Major

### 1. `extends` and `within` share one grammar slot, so set-based conditions can't take a trait inline

The form is `Name [in U] [extends C | within U] [= D]`. `within` is a set relation like `in`, but
it sits in `extends`'s slot. So it can't be combined with a trait or a struct constraint, while
`in U extends C` can:

- `<U, T within U extends Comparable>`, the Java and Kotlin `T: U, T: Comparable` pairing, has no
  inline form.
- Neither does "exactly inside this shape, and `Sendable`":
  `T within struct { x: Int } extends Sendable`.
- Both end up in `where`. Yet Rule 7 says inline is canonical and the formatter moves
  single-parameter conditions inline. Here it can't, so `where` keeps conditions on a parameter's
  own binder, which is the split Rule 7 meant to remove.
- Entries have the same gap: `:` is `extends` and `:=` is `==`, but there is no entry for
  "`S["x"]` within an exact shape".

**Fix.** Use `Name [in U | within U] [extends C] [= D]`. The two set relations share one slot, and
`extends` takes traits and braces after either. `in U extends T` with a type, and
`within U extends T` with a type, are both "only narrowing" errors, which is one rule instead of
two. Entries can then take `x within U` beside `:` and `:=`.

### 2. A union condition is a requirement the body can't use, starting with `?`

Rule 2 lets you write `T extends { x: Int } | None` and `meta: { id: Int }?`, then says "a body
knows a union holding a trait or braces only as `T`". The most common open record in practice is
an optional nested one, and TypeScript users write it as `meta?: { id: number }` and read
`t.meta?.id`. Here:

```ista
fn label<S extends { meta: { id: Int }? }>(s: S) -> Int?:
    s.meta?.id          # refused: S["meta"] is known only as itself
```

The caller is still checked against the condition, so the condition costs what a requirement
costs and gives the body nothing.

**Fix.** Don't defer the general narrowing; give the body the members it can tell apart by a test
it can already write. For `C | None` (`C?`), and more generally for members told apart by `none`
or a literal, narrowing by that test leaves the rest meeting their conditions. So `s.meta?.id`
reads `S["meta"] - None`, which meets `{ id: Int }`. That is one rule on `?` and literal tests,
and it covers the cases that matter.

### 3. Carried: `price: Int` means "fits" inline and "exactly" in a trait (declined by decision 17)

`T extends { price: Int }` accepts a struct whose `price` is `1`. `T extends Priced`, with
`trait Priced { price: Int }`, refuses it. Both appear after `extends`, and Rule 2 glosses both
readings as "has at least". A trait field is read-only, so letting it fit is sound, and keeping it
exact has a cost with no benefit. TypeScript readers in particular expect `interface` and object
type literals to agree.

**Fix.** Read a trait field requirement as `Self["price"] extends Int`, and keep getters as
witnesses. If the human keeps decision 17, add one sentence to Rule 4 saying why a declared field
stays exact, so the difference doesn't read as an accident.

## Minor

### 4. What a body knows from `extends P`, with `P` a type parameter or an unreduced alias, is unstated

The table decides `extends` "after aliases and substitution", and `fn f<P, T extends P>(t: T) -> P`
is an error. Three questions remain open:

- **What the body may assume.** In `<P extends { x: Int }, T extends P>`, every reading of `P`
  (a declared struct, a shape, a narrower shape) gives `T` a field `x` fitting `Int`. Can the body
  read `t.x`?
- **Whether it is a type bound.** Rule 3 (inference) and Rule 1 (naming only earlier parameters)
  depend on that, and `P`'s top isn't known at the declaration.
- **Whether `extends P` that gives the body nothing deserves a hint at the declaration**, rather
  than only at the misuse.

**Fix.** Say: "the body knows what holds under every reading of the operand, which for a bare
type parameter is what its own conditions give". An `extends` whose operand's top isn't known
there is not a type bound.

### 5. Implication between binder conditions isn't stated

A generic body that uses `Holder<T2, P2>`, where `Holder` declares `<P, T within P>`, must prove the
condition from its own conditions. Rule 4 lists implication only for entries. The chain for binders
is `== U` implies `within U` implies `extends U`, `in U` implies `within U`, and
`extends { x := Int }` implies `extends { x: Int }`.

**Fix.** Add one bullet to Rule 2 with that chain, and note that the one satisfaction check
(implementation notes) applies it.

### 6. Rule 8's table contradicts Rule 2's "top"

Rule 2 reads braces open at the whole top of an `extends` operand: its union members and its `&`
parts. Rule 8's first row names only "right after `extends`, as a case's whole pattern, or after an
entry's `:`". So `ista fmt` writes `T extends Sendable & struct { x: Int }` and
`case struct { x: Int } | None:`, with the "exact" keyword on an open reading. The spelling is the
reader's only cue, so it must not say the opposite of the meaning.

**Fix.** Row 1 should read: "at the top of an `extends` operand, a case's pattern, or an entry's
`:` (its union members and `&` parts)".

### 7. Repeated `infer` variables under fitting

The spec's "a later bare `T` in `P` must be that same part" (`case Pair<infer T, T>:`) is
unaddressed. If the second `T` only has to fit, binding becomes order-dependent: with `Pair`
covariant, `Pair<Int, 1>` matches (T is `Int`, and `1` fits `Int`) while `Pair<1, Int>` doesn't.

**Fix.** Keep identity for repeats (`T` must be the same part, Rule 9's "exactly"), and say so in
Rule 6.

### 8. Trait arguments by variance: which witness, and what "nowhere" means for traits

- A type meeting both `Source<Int>` and `Source<Int?>`, through two declared witnesses, now meets
  `T extends Source<Int?>` twice. §8.3 resolves this for `any` ("the closest is taken"), but Rule 2
  doesn't. Reuse that rule.
- Rule 5's `DataKind` covariance cites §8.1's "one occurring nowhere is covariant", which is a
  struct and enum rule. §8.3's rule for traits ("invariant otherwise") doesn't settle a parameter
  that no requirement names. Add it to the §8.3 spec change.

### 9. Whether a single braces condition admits `Never` and unions is unstated

§4.6 says a struct-constrained parameter "stands for neither" `Never` nor a union. Rule 2 makes `|`
per member of `T`. So is `T extends { x: Int }` with `T = Point3 | Pixel` accepted? TypeScript
accepts it, and every member has `x`. Reduction in generic bodies depends on the answer.

**Fix.** State it. Admitting it (per member, as `|` already works) is the consistent choice; then
restate §4.6's "stands for neither" for `in` only.

### 10. The gloss "has at least" is wrong for types

`T extends Int?` admits `None`, which has less than `Int?`, not at least as much. The gloss holds
for traits and shape fields only, yet it is used in the description, Rule 2's heading and
decision 1.

**Fix.** Gloss `extends` as "fits where `C` is expected (TypeScript's assignability), with a
shape's width open", and keep "inside" for `within`.

### 11. The tuple seam: proposal 12's candidate conflicts with Rule 4, and tuple elements aren't placed

- Proposal 12's open question 2 floats `A extends tuple & { [_]: Stringable }` and
  `tuple & { 0: Int }`. Proposal 22 Rule 4 says only a struct type meets braces, with keys being
  field names. Since 22 lands first, its Rule 4 either keeps that door open ("a struct, or a tuple
  once proposal 12 lands; keys are a product's keys") or closes it now.
- Rule 2's "top" covers union members, `&` parts and shape fields, but not tuple elements. Proposal
  12 treats tuples as products like structs, so is `T extends ({ x: Int }, Int)` open at element 0?

**Fix.** Settle both in Rule 2 and Rule 4 now.

### 12. `within` a meet of braces is `Never`-only, which surprises TypeScript readers

`T extends { x: Int } & { y: Int }` asks for both fields. `T within { x: Int } & { y: Int }` is
inside two disjoint exact shapes, so only `Never` satisfies it. TypeScript readers expect
`{x} & {y}` to be `{x, y}`.

**Fix.** Make a `within` operand that reduces to `Never` an error at the declaration, with a hint
pointing to `struct { x: Int, y: Int }`.

## Nits

### 13. Rule 4's reads-and-writes list omits values built from `S`

Rule 4 lists places, borrows, compound assignment and `&self`. It doesn't list update copies,
struct literals or comprehensions that build an `S`: `struct{...s, x: 5}` under `x: Int` is refused
for the same reason. Add them so the rule is complete.

### 14. Examples

- `case Box<_ extends Number>:` (Rule 6): `Number` is defined nowhere in the spec or std.
- `fn keep<T within { x: Int }>(t: T) -> { x: Int }` (Rule 2) uses bare braces in two places where
  Rule 8's formatter writes `struct { … }`.

### 15. Grammar edges

- Rule 1's form lacks `== T`, which Rule 6 gives `_`.
- `where T == Int`, an own parameter equal to a concrete type, is unstated. It is presumably the
  same error as `==` between two parameters.
- `gives`/`takes` and `...` are still missing from the form.

### 16. Carried: parentheses around braces

`T extends ({ x: Int })` is unstated. §8.3 says "parentheses group types", which suggests the exact
shape, or an error.

### 17. "Never a conversion that rebuilds" and "as it is" conflict with the spec

§8.1's variance text says "an `Array<Int>` into an `Array<Int?>` wraps each item", and Rule 9 itself
cites one-set spellings "that a conversion rebuilds". Say that per-instantiation code inserts these
conversions, rather than claiming none happen.

### 18. Rule 8's cost now buys only a reader cue

Rule 8 puts the keyword on every shape type. Since the keyword no longer decides anything, its
only value is the reader cue, and new 6 shows the cue can mislead. Worth one more look at whether
the corpus-wide churn earns it. This is a judgment call, not a defect.

## Root causes

**R1. `extends` is defined by cases on its operand's resolved kind, but bodies are checked before
operands resolve (new 2, 4, 9, 11, 12).** The table answers "what does the caller satisfy?" for
every resolved operand. It doesn't answer "what may the body assume?" for an operand that is a
type parameter, an unreduced alias, a union of conditions or a tuple. Each gap then gets a local
answer ("only as `T`", "left for later") or none. One principle closes all of them: **the body
knows what holds under every reading**, with narrowing by tests the body can already write. That
is less rule than the current per-case answers, and it is what makes `?` work (new 2).

**R2. A set relation sits in the trait slot (new 1, 15).** `within` and `in` are both
"inclusion in a set of values", while `extends` with a trait or braces is "has at least". Putting
`within` in `extends`'s slot breaks the grammar's parallel structure, pushes ordinary pairings
into `where`, and leaves entries without a spelling for inclusion.

**R3. Fitting was adopted in patterns, but identity-based leftovers remain (new 7, 8).** Repeated
`infer` variables and the choice of witness both assumed exact matching. Each needs a one-line
restatement under the new relation.

**R4. Declared constructs keep the old reading while inline ones change (new 3).** Trait fields
stay exact while inline entries now fit, so the same text after `extends` reads two ways. If that
is intended, it needs its reason stated.
