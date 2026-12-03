---
description: fourth cold review of proposal 22 (type conditions) at 9c94e13bc, after `or` across relations, the spelling policy (Decision 30), covariant results, braces at a within/exactly root and the two-way case migration — status of round 3's findings, new findings ranked by severity, root causes; read before revising proposal 22 again
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, shapes, spelling, language, spec]
---

# Review: proposal 22, type conditions (cold, round 4, at 9c94e13bc)

```
REVIEW: plan (language proposal, no code)
VERDICT: changes required — 1 major (braces at a keyword root), 2 minor, 1 nit; each fix removes text
```

Checked against `docs/spec/`, the proposal's diff since 95af16c78, and the type printer. This is a
second opinion, not a ruling. Check each finding yourself; every decision is yours.

## Status of round 3 (`proposal-review-ruvoge-3.md`)

| # | Finding | Status |
| --- | --- | --- |
| M1 | `case struct { … }:` and `case { … }:` swap meanings; migration one-way; bare `struct` has no fate | **Fixed.** One-pass two-way rewrite, `case struct:` → `case {}:`, `S is struct` → `S: {}`, bare `struct` an error, a test per migrated case. No diagnostic for old meanings, with the reason stated (no users) |
| m2 | "A struct's fields, or none" unwritable; `where` loses mixed unions | **Fixed** by `or`: `T: None or extends Point`, `where K.Key extends { id: Int } or within None`. It adds a second pair of joiners (m10) |
| m3 | Rule 3's `Pixel` refusal vs Rule 4's settling | **Fixed** (Decision 32: `f(pixel)` settles and converts, `f<Pixel>` is refused, with the reason) |
| m4 | Decision 28 undefined for annotated structs | **Fixed:** visible fields, annotations play no part |
| m5 | Mapped types under "braces are always a shape" | **Fixed** by reversing: braces holding a mapped member are a type, so the printer, §10.5 and §11.3 need no change. The exception is read off the braces' own content, which M9 contrasts with |
| m6 | Rename checklist misses `docs/arch/` | **Fixed** |
| n7 | Trait `x: T` accepted only to be rewritten longer | **Answered:** Decision 30 names it as the policy's one exception, with the reason |
| n8 | `keyof({})` | **Fixed** (an error; in the checklist) |

## Major

### M9. Braces at a `within`/`exactly` root are a type: the kind is again read off the context

**Principles:** one shape per concept; local reasoning; the proposal's own Decision 2.

Rule 1 keeps braces a shape in a type position because "the same text after a `:` would read two
ways". The new exception makes braces at a `within` or `exactly` root a struct type, and braces
nested inside them a shape again. So the same text now does read two ways, decided by a keyword
some tokens away:

```ista
case { id: Int }:                     # shape: any struct with id
case exactly { id: Int }:             # struct type: exactly that one
case exactly { meta: { id: Int } }:   # outer a struct type, inner a shape:
                                      # not exactly struct { meta: struct { id: Int } }
```

`exactly` reads as deep, but its braces aren't. Four further costs:

- **"Root" is undefined for a union.** Rule 8's own example is `where K.Key extends { id: Int } or
  within None`. Is `{ a: Int }` in `within { a: Int } | None`, or in
  `exactly { a: Int } | { b: Int }`, at the root?
- **`in` is left out,** though it too takes only a type (Rule 2: "each stands for one type").
- **The anonymous struct type gets two canonical spellings.** It is `struct { … }` in a parameter
  or an alias, and `{ … }` after `exactly`, which `ista fmt` produces from `exactly struct { … }`.
  Hovers and errors print `struct { … }` (`anonymousText`), so a message doesn't match the source.
- **The canonical inclusion test is undecided.** `case within { id: Int }:` and
  `case struct { id: Int }:` mean the same thing and are equally long. Rule 3's list of where a
  keyword stays ("`extends` before a struct type, `exactly`, `in`, and `and`/`or`") omits `within`,
  so `ista fmt` writes `case struct { id: Int }:`. The header example, Rule 3's `Pixel` example
  (line 301), Rule 5 and Rule 7 all use the form fmt rewrites.

**Fix:** drop the root exception.

- Exact is written `exactly struct { … }`.
- Inclusion is the bare `struct { … }`, so the `within { … }` examples go.
- The brace rule is back to one exception, read from the braces alone: braces are a shape unless
  they hold a mapped member.

The cost is 7 characters per exact case (one corpus test today). The table rows at lines 567, 590
and 592 and the `exactly struct` → `exactly { … }` rewrite in Rule 3 go with it.

## Minor

### m10. The joining table's axis isn't the rule it applies

**Principles:** one home per rule, stated as a criterion.

The columns read "inside one relation, or bare part by part" for `&`/`|` and "across relations"
for `and`/`or`. Yet `T: Status | { id: Int }` joins `within` and `extends` with `|`, and the text
under the table calls that correct. The rule the examples actually follow is simpler: `&` and `|`
join operands (the parts of one bare form, or of one keyword's operand); `and` and `or` join
conditions (keyword forms).

**Fix:** state that sentence and drop the table. "`|` inside `extends` is 'either condition'"
(Rule 3) then follows from it and needs no separate statement.

### m11. Decision 30's criterion doesn't produce its own errors

**Principles:** no double standards (a stated rule with unstated exceptions).

Decision 30 accepts "every spelling with one reading" and has `ista fmt` shorten it. But Rule 2
makes these an error ("`in` and `exactly` take no `or`"), though each has exactly one reading and a
shorter form:

- `S in A or in B` is `S in A | B`;
- `T exactly Int or exactly String` is `T in Int | String`.

**Fix:** pick one.

- Apply the policy: accept them, and fmt rewrites them. This deletes the "take no `or`" rule.
- Or narrow the criterion to what it actually is, for example "accepted when fmt has a shorter
  form of the same meaning; otherwise the error suggests it".

**A question, raised once:** the policy turns earlier errors (`<T: extends C>`, `and` between bare
parts, `within A and within B`) into permanent aliases. Each one is surface that the parser, §8.5,
the LSP and every reader of unformatted code carry. An error with a fix-it teaches the same thing
and keeps one form, as Rust and Kotlin do. Gofmt-style leniency is a defensible choice, but it is
the opposite direction from "one way per problem". That is the human's call.

## Nits

- **n12.** The header's new `keep<T: Status | None>` is commented "each part by its kind", but both
  parts are types, so it is just `within Status | None`. `T: Status | { id: Int }` would show what
  the comment claims.

## Intuitiveness, briefly

Settling `f(pixel)` while refusing `f<Pixel>`, and the hint on `T: Point` for a non-generic
`Point`, both meet the Kotlin user's first mistake with a message instead of a surprise. `or`
reads as English, and `T: None or extends Point` is predictable. What still surprises is M9:
`exactly { meta: { id: Int } }` isn't deep.

## Root causes

- **Brevity bought with context.** The root exception saves 7 characters and brings back
  position-dependent reading, which Decision 2 exists to remove. A test for any spelling exception:
  can a reader tell the kind from the token itself? The mapped exception passes it; the root
  exception fails it.
- **Rules stated as intent, not as a criterion.** The joining table ("one relation") and
  Decision 30 ("one reading") describe what the author means, and the examples and errors next to
  them disagree. Each rule in §8.5 should be a test a reader can apply and get the proposal's own
  answers from, with no exception it doesn't itself produce.

## Architecture doc

The rename now covers `docs/arch/` (m6). Nothing else changes there.

## Debt filed

None: this is a review before code. Nothing is tracked yet.
