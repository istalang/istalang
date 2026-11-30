---
description: QA of flaky-debt P3 (a)+(b), completion R1–R7 — the verdict, the one spec violation left in R1's `for` offer, and the sweeps' results; read before merging P3
owner: qa
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, completion, qa]
---

# P3 (a)+(b) QA

Tested the committed `HEAD` 3514652f9 (diff `c24f52b14..HEAD`) in a clean detached worktree, so the
implementer's uncommitted edits in the p3 worktree did not enter.

```
VERDICT: fail

VIOLATIONS
1. §10.5 / §3.2 (a struct comprehension is the last item of its literal; nothing follows it) —
   completion offers `for` and fields after a comprehension already written, where the parser
   reports 2032 ("A struct comprehension gives the literal's other fields itself: it is the last
   item…") for whatever is written there.
   repro:    completionsAt over, with the cursor at ‸:
               struct Pair:
                 first: Int
                 second: Int
               fn f(q: Pair, k: Int) -> Pair:
                 Pair{for K in keyof(q): [K]: 1, ‸}
             (same for an indented value: `const p: Pair =` / `for K in keyof(q): [K]: 1` / `‸`)
   observed: ["first","second","for"]
   expected: [] (nothing may follow a comprehension)
   note:     `literal-field.ts` `endsItems` checks only position, never a StructComprehension among
             the other items; the fields offered there are pre-existing, `for` is new.

2. §5.2 / §10.5 / cheat sheet (`struct{id, for k, v in ...rest: …}`) — an anonymous struct literal
   with no expected type is where a comprehension is most written; `for` is not offered.
   repro:    `const s = struct{id: 1, ‸}`, `struct{k, ‸}`, `struct{‸}` (any 4-line program with
             `fn f(q: Pair, k: Int)`)
   observed: [] for all three
   expected: includes `for` (and `...` as first item), as `Pair{first: 1, ‸}` offers it
   cause:    `literalItems` gates `for` (and `...`) on `fields.length > 0`, which is empty
             without a built struct type.
   Both match the reviewer's items 1 and 2 (`p3-reviewer-buto.md`); the uncommitted tests in the p3
   worktree (`an item after a comprehension`, `an anonymous struct's braces`) already pin them.

E2E TESTS ADDED
None. The diff's own examples already cover every spec behaviour by completion-level examples
(no e2e needed): expected.test.ts (R3: 5 callee/call cases), going-on.test.ts (R2), member.test.ts
(R4 `m?.`, R6 `S[K].make`, R7 field loop, the six corpus sites pinned: B104 ×3, B169, `maybe?.city`,
`log?->value.push`), literal-field.test.ts (R1: 3 offers, 4 refusals), grammar/index.test.ts
(`takes` refuses a placement error away from the word; `recursive-match@801`, `form-schema@2049`
pinned as deterministic examples), annotation/index tests updated for `for`.

UNCOVERED
- B64 (phase c) not in this diff; its row is kept.
- Ranking risk from R3 (a function callee now ranks against the call's expected type): the existing
  completion/presentation suites pass; no dedicated example.
```

## Evidence

- Affected tests (completion folder, `lsp/providers/completion.test.ts`, `compiler/parser`): 43 files,
  2209 passed, 377 skipped (B64's `describe.skip`, phase c).
- **Whole site lists swept once, 0 failures** (acceptance): the two sampled properties rewritten as
  exhaustive loops over their `constantFrom` lists, on HEAD. Grammar: statement sites and operand
  sites (4185 total per the research); member sites (2117 per the research). Both files passed
  (73 tests, 659 s); a failing site would have failed the `expect(bad).toEqual([])`. The sweeps are
  scratch copies, not committed.
- Tracker: B104, B165, B169, B207, B210 removed; B64 kept; no seeds in the rows touched.
- Probed, no defect: `?.` on `none` and `panic(...).` offer nothing (R4); a field loop's `value.`
  offers what every pass has (R7); `Pair{first: 1, fo‸}` and `T:` form offer `for`; `{` and `,`
  triggers offer fields alone; an item before more entries, beside a spread, or in a map offers no
  `for`; a lone `for` after an earlier comprehension, `for` at two indented comprehensions, and a
  comprehension before a named field all report 2032 in the parser (the oracle's new misplacement
  count matches).
