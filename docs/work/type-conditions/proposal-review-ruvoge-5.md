---
description: fifth cold review of proposal 22 (type conditions) at a6988ea54, after braces read alone, operand vs condition joins, and the rewrite of joins with one reading — status of round 4's findings, new findings ranked by severity, root causes; read before revising proposal 22 again or planning `ista fmt`'s condition rewrites
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, spelling, formatter, language, spec]
---

# Review: proposal 22, type conditions (cold, round 5, at a6988ea54)

```
REVIEW: plan (language proposal, no code)
VERDICT: changes required — 1 major (two rewrites change meaning; a one-sentence fix), 1 minor
```

Checked against `docs/spec/` (§4.5, §4.6, §8.1, §10.3) and the proposal's diff since 9c94e13bc.
This is a second opinion, not a ruling. Check each finding yourself; every decision is yours.

## Status of round 4 (`proposal-review-ruvoge-4.md`)

| # | Finding | Status |
| --- | --- | --- |
| M9 | Braces at a `within`/`exactly` root read as a type | **Fixed.** Braces are read alone. `within { … }`, `exactly { … }` and `in { … }` are the "a condition" error, `in` included. The examples use `case struct { … }:` and `case exactly struct { … }:` |
| m10 | The joining table's axis | **Fixed:** `&` and `\|` join operands, `and` and `or` join conditions. `and` binds tighter than `or`, as for `Bool` |
| m11 | Decision 30 vs the "take no `or`" error | **Fixed** by rewriting, as I suggested. But that suggestion was wrong under Rule 2's member-by-member rule; see M12 |
| m11 question | Whether the lenient policy is wanted | **Kept** (Decision 23). The human's call; not raised again |
| n12 | `keep<T: Status \| None>` example | **Fixed** (`Status \| { id: Int }`) |

## Major

### M12. Two of the new rewrites change the meaning, while fmt promises "exactly the same meaning"

**Principles:** single source of truth (two rules decide one question differently); a formatter
never changes behaviour.

Rule 2 now says that a union condition, "one joined by `|` or `or`", is met **member by member**.
`in` and §8.1's member parameters say the opposite: "exactly one member … never several", and a
union argument is refused. The new rewrites map one rule onto the other:

```ista
fn f<T exactly Int or exactly String>(t: T)   # or, member by member: T = Int | String meets it
fn f<T in Int | String>(t: T)                 # fmt's output: T = Int | String is refused (§8.1)

fn g<S in A or in B>()                        # a1 | b1 meets it, member by member
fn g<S in A | B>()                            # fmt's output: refused, "never several"
```

The round-4 error ("`in` and `exactly` take no `or`") avoided this. My m11, which suggested
accepting and rewriting these, missed the member-by-member rule, so the fault is partly that
suggestion.

`in U and within V` → `in U & V` has a smaller version of the same gap. A member of `U` that
isn't within `V` but has a literal of its base inside `V` makes the two sides differ. With
`U = Int | String` and `V = 1 | 2`:

- the original is met by nothing: `S` is filled with the base `Int` (§8.1), which isn't within
  `1 | 2`;
- the rewrite, `in 1 | 2`, is met.

**Fix:** one sentence, pick one.

- **`or` beside `in` or `exactly` is met by the whole subject, never member by member.** The
  rewrites then hold, and Rule 2 states the exception once. Simplest if the rewrites are wanted.
- **Or restore round 4's error** for `or` beside `in` and `exactly`, and drop those two rewrites.
  Fewer rules. A rewrite with no use case in the corpus isn't worth a rule exception.

Either way, also:

- keep `in U and within V` as written, or drop that rewrite;
- have the plan test every fmt rewrite as a property: for generated conditions and subjects
  (fast-check, as AGENTS.md prefers), the set of subjects meeting the condition is the same before
  and after formatting.

## Minor

### m13. `infer V: U` became canonical; the reason the keyword stayed is dropped unanswered

**Principles:** readability; one canonical form, used by the proposal itself.

At 95af16c78, Rule 3 kept `within` after `infer V` because "`infer K: Int` inside a member would
chain colons". Now `infer V within U` becomes `infer V: U`, so the canonical open test with a bound
reads:

```ista
case { id: infer K: Int }:      # was case { id: infer K within Int }:
```

Rule 7 (line 454) still names `infer V within U` as the binding form, which is now the form fmt
rewrites.

**Fix:** pick one.

- Keep `within` after `infer` as a place where a keyword says what the bare form can't say
  readably. Add it to Rule 3's list of where a keyword stays.
- Or keep `infer V: U`, say why the colon chain is acceptable, and change Rule 7's example.

## Intuitiveness, briefly

The kind can now be read from the token alone, everywhere. The case forms line up for a TS or Rust
reader:

| Form | Test |
| --- | --- |
| `case { id: infer K }:` | open |
| `case struct { id: Int }:` | closed, inclusion |
| `case exactly struct { id: Int }:` | identity |

`and` above `or`, as for `Bool`, needs no new learning.

## Root causes

- **Rewrites listed by example, not derived.** The fmt rules (Rule 2, Rule 3, Decision 23) are a
  list of input → output pairs, each plausible alone. None is checked against the rule that
  decides what a condition means: member by member for a union, one member for `in`.

  A formatter rewrite is a theorem: "these two conditions are met by the same subjects". State
  each one where its proof lives, next to the relation it follows from, or test it as a property.
  Then a later change to the relations breaks a test, not user code.

## Architecture doc

No change from round 4: the rename covers `docs/arch/`.

## Debt filed

None: this is a review before code. Nothing is tracked yet.
