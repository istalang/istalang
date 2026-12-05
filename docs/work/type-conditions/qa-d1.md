---
description: QA of debt fork d1 (Q206, B243, Q212, Q204, Q182, P67, P66) — verdict, findings, tests added
owner: qa
status: done
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [type-conditions, debt, qa]
---

# QA d1 (aa2d3c3c6..a4b810c69)

VERDICT: pass (no violations; 2 spec gaps reported)

## Row by row

| Row | Result | Evidence |
| --- | --- | --- |
| Q206 | closed, valid | The `Comparable`/`Iterable` crash and false 5137 do not reproduce at base `aa2d3c3c6` either (the four programs are green there): the row was stale. `bound-cycles.test.ts` now guards them. |
| B243 | fixed | Base: `T: T`, `A: B, B: A` (alone and beside an overload) overflow the stack. Head: one 5137 per binder of the cycle. Also probed at base/head: struct, alias, trait-method binders, a cycle of three, `and Named`, `within`: base throws `RangeError`, head reports 5137 at each binder. F-bounds (`Comparable<T>`, `Iterable<T>`) stay accepted; `Box<T>` bound still 5834 as at base. |
| Q212 | fixed | Regression test in `revisions.test.ts` replays the row's edits; green. |
| Q204 | fixed | 6 groups (729 alternatives) → one 5842 at the condition's span in a function bound, a struct bound, a case, a nested position; 12 groups returns in ms (was unfinished at 10); 5 groups still checks. A call using the too-large parameter reports only 5842 (error type absorbs). |
| Q182 | closed, no code change | The supertrait form is `A` vs `A & B` where `A` implies `B` by a witness; the constructor's record knows only "a trait implies itself", so the two keep two keys. Not observable through the spec (no behaviour differs); the comment in `normal-condition.ts` now says so. Reason is in the commit message and comment only, not in the tracker (row deleted). |
| P67 | closed, valid | `heldApart` already memoizes by (member index, shape alternatives taken): 11 shape-less alternatives × 11 members + a failing last member returns in 2.4 s at base and head. Covered by `meets/members.test.ts` "asks each member of each alternative once per set of shapes taken". |
| P66 | kept, profiled | Tracker row now states 120 ms of 12.2 s (~1%). Not verified by me (profile not rerun). |

## Findings (spec gaps, not violations)

1. **The 256-alternative cap (5842) is in no spec text or proposal.** Proposal 22 Rule 2 / spec §8.1 give no limit; a program the spec accepts (6 groups of 3) is now an error. Needs a line in the spec (as proposal 21 names its question budget).
2. **The cap counts linear alternatives too.** `fn f<T: extends {f0: Int} or … or extends {f256: Int}>` (257 plain `or` alternatives, no groups) reports 5842, whose message says "its groups distribute to more than 256 alternatives". 256 passes, 257 fails. Either word the message for both or count only the distributed product; spec decision.

## Tests added

- `constructs/declarations/conditions/condition-size.test.ts`: 5842 is reported once, at the condition's own text, in a function bound, a struct bound, a case and a nested position; once per declaration; a call using the parameter reports nothing more. (The existing tests compared a deduplicated code set, so "once" was unchecked.)
- `constructs/declarations/conditions/bound-cycles.test.ts`: cycles at struct, alias and trait-function binders, of three, through `and`, `within`, a union with itself, each reported at every binder (base: stack overflow); F-bounds and `extends`-bounded chains stay accepted.

Ran: `bound-cycles`, `condition-size`, `revisions` test files (all green). No full verify (lead's).
