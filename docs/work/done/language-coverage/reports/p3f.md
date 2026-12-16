---
status: done
---
PHASE p3f — done

SHIPPED:
- Chapters 10–11 are covered in the conformance tree, grouped by rule within each section, with ports from the peer suites (`#@ from:`).
- Every language-level case of the 54 owned TS files is in the tree. The moves were mechanical:
  - each owned test ran once with its helpers recording the program and what it reported or gave;
  - a generator merged each rule's cases into one module, sharing each declaration's most common form and renaming only the cases that declare it otherwise;
  - `-u` wrote the markers, and a check compared every case's marked codes with what its TS test recorded (0 mismatches).
- Run cases became suites. A suite whose cases draw warnings by design imports them from a sibling `<rule>-cases.ista`, which marks the warnings. 28 TS files are deleted.
- What stays in TS asserts what markers can't state:
  - message wording and arguments (`selectors.test.ts`'s "5400 x missing 3", `decided-tests`' always-true/false wording);
  - editor hovers and completions;
  - decided values;
  - incremental rechecks (`variant-facts`, `pattern-constants`, `case-takes`);
  - lowered entries (`field-loops.test.ts`);
  - recursion-cycle checking order and a prelude-only program (`check.test.ts`);
  - parse trees;
  - properties over generated programs.
- Gap rows of `research/coverage-ch09-13.md` §10–11 written from the spec:
  - blocks, the precedence table, and user operators with their traits and compound assignments on every place;
  - optional reads (`?->`, `f?.(x)`, `xs?.[i]`, `!`'s panic, `(a?).b`, boxed difference);
  - comprehension bodies (`is` filter, own Iterable, block body, `?`, `await`);
  - pattern names and values (5402, `case "draft" as d`, negatives, qualified constants, Decimal and Float);
  - coverage rules (Never `Err`, ranges over literal unions, `any` needs `_`, `==` constant as guard, erroneous pattern covers nothing);
  - field-loop edges (a Never subject, a label across passes), an upcast in `select`, and pattern interactions (handles, awaits, generic Never, upcasts).
- Both ratchets are empty for ch10–11.

DEVIATED:
- 5423–5425 (§6.1 parameter patterns) and 5436 (§12 `?`) stay in the ch11 group of uncovered-codes.ts, with reasons naming p3b and p3g. Following mifu's rule, lines my tests cover were deleted wherever they were filed, other chapters' groups included.
- The moved cases land in the sections they test, ch03–08, 12, 13, 15 and 17 included, as new files only.

PLAN IMPACT:
- `test/sweep/sweep.ts` skips a subject whose every applicable check is opted out of; vitest refused the empty describe.
- Ch11 runs in two slices (`11-control-flow-and-patterns-2.test.ts`).
- The narrowing and check test kits lost their unused helpers.

DEFERRED:
- Qp3f-1 (`case Never`: refused or ruled out?) is in spec-questions.md, untested until answered.

DEBT FILED:
- debts.md: suites can't carry markers (the `-cases` split); owner lead/harness.

QA:
- Round 1: "VERDICT: fail … 1. B701 is filed but not marked … 2. Moved assertions were left behind in files the phase owns" (tests-as-membership, matching, type-parameter-cases). QA wrote agreeing-tuples-with-none.ista (B701), committed here.
- Round 2: "VERDICT: fail … One violation remains … the coverage ratchet fails … [4013, 'not covered yet (p3g)']".
- Round 3: approve, recorded with `herd verdict` on 36901b055, no further text.

REVIEW:
- Round 1: "VERDICT: changes required". Shared preludes copied per case, names cut from TS titles, "(moved from X)" headers, four files over 400 lines, a lint failure, no report. Debt filed: suites can't carry markers.
- Round 2: "everything from my report is fixed … One thing is left, and it blocks: check.test-kit.ts:8 … biome format".
- Round 3: "p3f recheck b46dce27c: approve".
- Round 4: "p3f recheck 36901b055: approve. Every marker moved over intact (the +/- sets are equal), and the two keyed-reads splits left say why in their headers."

RISK:
- B700, B701 and B702 are open:
  - B700: a generic alias pattern on a union is only ruled out;
  - B701: tuples differing by None don't agree on their join;
  - B702: `take(id(([])))` checks clean and crashes lowering, opted out of acceptedLowers.
- B701's file, written by QA, sits in 04-types/03 (p3a's chapter).
- uncovered-codes.ts deletions across other groups will overlap other phases' hunks at merge.
