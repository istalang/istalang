---
description: QA round 2 of flaky-debt P3 — the round-1 findings fixed, phase (c)'s B64 sweep checked; read before merging P3
owner: qa
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, completion, qa]
---

# P3 round 2 QA

Tested the committed `HEAD` ba7080be5 (diff `3514652f9..HEAD`; whole partition `c24f52b14..HEAD`) in a
clean detached worktree. Round 1: [p3-qa-zerola.md](p3-qa-zerola.md).

```
VERDICT: pass

VIOLATIONS
none. Round 1's two are fixed:
1. After a comprehension (`Pair{for K in keyof(q): [K]: 1, ‸}`, the indented form, and a partial
   word there) completion now offers [].
2. Anonymous structs: `struct{‸}` → [`...`, `for`]; `struct{id: 1, ‸}` and `struct{k, ‸}` → [`for`];
   `{` trigger → [`...`] alone; beside a spread → fields, no `for`.

E2E TESTS ADDED
None. The diff's examples pin both fixes (literal-field.test.ts: anonymous struct offers `for`,
after a comprehension offers nothing) and B64 is now the sweep itself.

UNCOVERED
- R3's ranking risk (a function callee ranks against the call's expected type) has no dedicated
  example; completion suites pass.
```

## Evidence

- Affected tests (`completion/`, `compiler/parser`): 42 files, 2214 passed.
- **B64 sweep** `src/editor/lsp/providers/completion-corpus-*.sweep.test.ts`: 10 slices, 3654 tests
  passed, 2 workers.
- **Mutation:** with R3's `callOfCallee` removed from `valueNamedBy` in a scratch worktree, slices 1–2
  go red with 33 failures (`14:4 Ok`, `32:16 Circle`, `84:56 Rejected`, `48:20 Ready`…): the sweep
  guards R3 and names the site.
- **Whole site lists swept once, 0 failures** on HEAD: the grammar statement and operand properties
  and the member property, rewritten as exhaustive loops over their site lists (74 tests, 936 s,
  2 workers). Scratch copies, not committed.
- Tracker: B64 removed; B220 filed (member target "is a type" decided two ways), a deliberate
  follow-up, not a violation. B104, B165, B169, B207, B210 stay removed.
- Judgement noted, not a violation: with every field of a named struct given, `Pair{first: 1,
  second: 2, ‸}` now offers nothing (was `for`); §10.5 says a field both named and given by the
  comprehension is given twice, and the example "an item after every field given" pins it.
- Out of this phase, seen and not filed: `struct{...q, ‸}` offers `first`, `second` though the spread
  already gives them (pre-existing field offer, not the `for` gate).
