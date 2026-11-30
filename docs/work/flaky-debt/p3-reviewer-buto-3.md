---
description: round-3 review of flaky-debt P3 (B220 paid, `for` restricted to indented values after LSP scenario failures) — read before merging P3
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, completion, review]
---

# P3 round 3: B220 and the brace scenarios

REVIEW: diff `1f1b323c4..10e3a762f` (3 commits)
VERDICT: approve with debt. Two one-line fixes are below. One product question goes to the user.

This is a second opinion, not a ruling. Check each point yourself and decide.

## What changed

- **B220 paid.** `namedType` now records every type it names. The three checker readers (member
  access, calls, named functions) ask it before their entity early-returns. Completion reads the
  checker's record first, `Pair` and `S[K]` alike, per pass. The syntax denotation is used only
  where no body holds the head: a namespace, or a type or a pattern. That is one reading per place.
  The tracker row is removed.
- **`for` is offered only at an indented value's last entry.** Braces never offer it. This fixes
  LI-05 (`exact: ['second']`) and TR-07/TR-07b (the invoked list equals the trigger list).

Run (2 workers): completion, hover, every LSP completion test (scenarios, protocol, all 10 B64
slices), and checker `access/`, `calls/`, `written/names/`, `lookup/`. **54 files, 5007 passed,
2 expected-fail, 0 failures.** I checked the other readers of written-type records: lowering's
`writtenTypeOf` is a different function over extern constants, and `data-kinds` and `signatures`
read type nodes. Only denotations and hover see the new records on identifiers, so a type's name
before `.` now has a type for hover too.

## QUALITY — must fix (one line each)

1. **DRY: `indexedNamed` now records its key twice.**
   (`checker/types/written/names/named-types.ts`)
   - `namedType(context, node.index)` now records the key itself, and every branch that returns a
     type records. That makes the following `context.recordWritten(node.index, key)` redundant.
   - Delete it, or the next change to how a key is recorded has two places to keep in step.
2. **Readability: the banner states a rule the code doesn't follow.** `literal-field.ts`
   `itemOpeners` says "Braces take no keyword: after their `{` or `,` the list is the fields", but
   braces still offer `...` at the first item (`index.test.ts` pins it).
   - Say what is true: braces take no `for`, because LI-02 and LI-05 pin the list after a `,` to
     exactly the fields, and TR-07 needs the invoked and trigger lists to match.

## QUALITY — filed as debt

1. Three checker readers must call `namedType` before `entityOf` only so the record isn't skipped.
   The same comment appears three times. A fourth reader in the old order would silently leave tools
   without the type. → **B225**

## Product question for the user (not a code defect)

The spec's main form of a struct comprehension is in braces: `struct{id, for k, v in ...rest: …}`
(§5.2, §10.5, cheat sheet). After this change completion never offers `for` there. The block comes
from the LSP scenarios, which were written before the comprehension had an offer:
- LI-01 lists "Not: keywords", yet `...` is already offered after `{`.
- LI-02 and LI-05 require exactly the fields after `,`.

There are two consistent choices:
- (a) Keep it as is, and add a note to LI-02 that braces offer no `for`.
- (b) Amend LI-02 and LI-05 to allow `for` at the last item, and offer it there on both invoked and
  trigger requests. TR-07 holds either way.

This is the user's or the PM's decision.

## CORRECTNESS

1. Question: inside a body, a type head the checker recorded nothing for (code it never reached)
   now gets no members, where the syntax fallback used to answer. All 10 corpus slices pass, so I
   found no such site. Note it in case one appears.

## ARCHITECTURE DOC

Still accurate.
