---
description: sixth cold review of proposal 22 (type conditions) at be2b23ee9, after joins kept as written, the infer keyword exception and mapped types spelled `struct { … }` — status of round 5's findings, new findings ranked by severity, root causes; read before revising proposal 22 again or planning `ista fmt`'s condition rewrites
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, spelling, formatter, language, spec]
---

# Review: proposal 22, type conditions (cold, round 6, at be2b23ee9)

```
REVIEW: plan (language proposal, no code)
VERDICT: approve with changes: 2 minor (one must-fix, one sentence each), 1 nit
```

Checked against `docs/spec/` (§5.2, §8.1, §10.5, §11.3), the corpus and the proposal's diff since
a6988ea54. This is a second opinion, not a ruling. Check each finding yourself; every decision is
yours.

## Status of round 5 (`proposal-review-ruvoge-5.md`)

| # | Finding | Status |
| --- | --- | --- |
| M12 | Rewrites of `in`/`exactly` joins changed their meaning | **Fixed as a formatter bug:** those joins are no longer rewritten, and the plan property-tests every rewrite. But the joins are kept valid with a member-by-member meaning, which raises m14 |
| m13 | `infer V: U` became canonical | **Fixed:** fmt keeps the keyword after `infer V`. This is named as the second deliberate exception, and the reason is given |

Also done in this round: mapped types are now `struct { [F in …]: … }`, so braces have **no
exception left**. Decision 2 now holds without qualification, and the printer change
(`mappedText`) is listed. That is the cleanest the kind rule has been.

## Minor

### m14. `S in A or in B`, met member by member, is a fifth relation with no body rules (must fix)

**Principles:** step back (remove the case rather than define it); every rule has one home.

Kept "valid as written, met member by member", `S in A or in B` admits a union subject:
`"a" | "x"`, with `"a"` from `A` and `"x"` from `B`. That breaks every guarantee Rule 6 gives
`in`:

- one member, never several;
- a literal member is a value in the body;
- one instantiation per member;
- exhaustive literal patterns.

Nothing says which of these still hold. "What a body knows" covers only `extends` and `within`.

```ista
fn d<S in Status or in Mode>() -> String: S     # a value? Rule 6 says yes for `in`; S may be a union
```

`T exactly A or exactly B` is the same: it admits `A`, `B` or `A | B`, so it is neither identity nor
`within A | B`, which also admits narrower types. Two conditions now exist that no one asked for,
with no corpus use and no stated body semantics.

**Fix:** one sentence, pick one.

- **An error, as in round 4** (`in` and `exactly` take no `or`, suggesting `in A | B`). Fewer
  rules, and nothing is lost. This is my recommendation.
- **Or define `or` beside `in`/`exactly` as met by the whole subject**, so it is one member of
  either. Then it equals `in A | B`, and the rewrite is safe again.

`in U and within V` and `exactly T and C` stay well defined (one member, or one type) and can stay
as written.

### m15. The rewrite criterion is stated by a proxy that misclassifies

**Principles:** a rule stated as a criterion, not an intent (round 4's root cause).

Rule 3 and Decision 23 say fmt rewrites "only spellings that differ in syntax alone, never a join
that would compute a type". But fmt does:

- rewrite `T within A and within B` → `T: A & B`. That computes a meet, and it is an equivalence of
  sets, not of syntax;
- refuse `in U and within V` → `in U & V`, which is the same operation, a meet in the operand.

The two cases differ in one thing only: whether the subjects meeting the condition are the same.
That is exactly what the new property test checks.

**Fix:** state that as the criterion: "fmt rewrites a condition only to one met by the same
subjects (the plan's property test checks each)". Drop "syntax alone" and "would compute a type".

## Nits

- **n16.** The spec checklist's grep ("braces after `<`, `:`, `=` and `(`") misses mapped types
  after `->` and in prose. Examples:
  - §10.5's `fn current(s: SettingsForm) -> { [F in keyof(SettingsForm)]: … }`;
  - §5.2's "`{ [F in keyof(S)]: T }` is an anonymous struct type";
  - §11.3's rest type `{ [F in K]: S[F] }`.

  §10.5 and §11.3 are listed only for `is` bounds. Add `->` and a plain grep for `{ [`, which finds
  every mapped type in the spec. The corpus has 7 such `.ista` lines, across 14 TS files.

## Intuitiveness, briefly

A newcomer can now read the kind from the token alone, everywhere:

| Form | Meaning |
| --- | --- |
| `{ … }` | a shape |
| `struct { … }` | a type |
| `case { id: infer K }:` | the open test |
| `case struct { … }:` | inclusion |
| `case exactly struct { … }:` | identity |

The two fmt exceptions (a trait's getter, `infer V within`) are each justified by how the shorter
form reads. Only m14's forms would surprise anyone, and nobody would write them on purpose.

## Root causes

- **Contradictions resolved by adding meaning instead of removing forms.** In M12, a formatter
  rule clashed with the member-by-member rule on a form nobody uses. The fix kept the form and gave
  it a third meaning. When two rules collide on an unused form, removing the form (an error with a
  fix-it) deletes the collision; defining it adds a rule the spec must state and the checker must
  implement.

## Architecture doc

No change: the rename covers `docs/arch/`, and the printer change is in the implementation notes.

## Debt filed

None: this is a review before code. Nothing is tracked yet.
