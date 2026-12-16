---
status: done
---
PHASE p3d — done
SHIPPED:
- Every language-level case of p3d's 56 owned TS files, plus `any-entries.test.ts` and
  `expected-results.test.ts` (added on main after the ownership list), is in the tree:
  - 1,276 diagnostic cases, as checked modules with markers;
  - 174 run cases, as suite tests (two as whole programs);
  - 30 multi-module programs, each in a folder of its own.
  - Every case was recorded from the passing TS test (source plus diagnostics or outcome) and
    verified to reproduce exactly in its merged file; markers come from `-u`.
- Files are grouped by rule within each section. Shared preambles are declared once per file.
  Cases that change program-wide witnesses or statics sit alone in a folder named for their rule.
  Every file is under 400 lines.
- TS side:
  - 35 files deleted whole.
  - 20 keep only cases that aren't language-level: properties, messages, hints (unmarkable), the
    checker/lowering APIs, completions and the host view. Their banners say what remains.
  - Unused kit exports removed.
- New spec-derived tests (ch08 thin and missing rows):
  - any normalization and the bare form; pack declarations and edges;
  - `T(x)` conversions, with `Int(NaN/inf)` panicking; iteration copies, with their `clone` twin;
  - built-in trait limits (DataKind, Disposable, object safety);
  - what a condition may name; contextual words;
  - shape mapped entries and writes; the getter shorthand;
  - overlapping union functions, ambiguous witnesses, generic requirements, calls through a
    requirement, default conditions.
  - Peer ports (`#@ from:`): rust coherence, dyn-compatibility and associated-types.
- Ratchets:
  - All ch08 codes are covered. QA added `wider-structs.ista` for 5882.
  - Lines this phase's tests now mark were deleted from other chapters' groups, per the lead's
    rule: 2001 2002 2028 2057 2310 2401 5871 5893 5127 5136 5137 5141 5142 5144 5160 5380 5381
    5223 5230 5810 5401 5422 5609 5615 5692.
  - `08/05-type-conditions` is off the sections list.
- Run modes, filtered to these files: slow sweep, corpus isolation and fmt round trip pass, 1,050
  tests.
- ch08 runner: 474–506 tests, about 25 s wall alone.
DEVIATED:
- Five whole-program files. They were created because a suite holding a warning must carry
  markers, which make it a checked module; three were rewritten warning-free (values unchanged)
  and returned to suites. Two stay whole, 5841 from their struct-type bound.
- Crash-every-await TS tests over tree files (`dispatch.ista`, `variance.ista`) were deleted, since
  the slow tier's run modes cover them.
PLAN IMPACT: none
DEFERRED: none
DEBT FILED: reviewer's two cross-phase lines in `debts.md`:
- the coverage ratchet forces edits to other chapters' groups;
- whole programs need live-main boilerplate.
QA: VERDICT: pass (recorded `herd verdict p3d approve`). I re-examined `ddc86b1b8` and `e892e1cd0`.
- **Quick conformance suite:** all 21 files pass (898 tests). The count is lower than the earlier
  934 because `ddc86b1b8` merges cases by rule.
- **Marked diagnostics:** the count across `test/conformance` is 1133 at `931abb0c5` and at HEAD,
  so the merge lost none.
- **My earlier fix:** `wider-structs.ista` is committed in `ddc86b1b8`, and 5882 is gone from
  `uncovered-codes.ts`.
- **Spec ambiguity:** `e892e1cd0` records my question about declared-to-anonymous struct
  conversion in `spec-questions.md`.
- **Slow sweep:** the `05-type-conditions` files now pass, 7 tests with no slow-test timing
  warning. The earlier 105 s `acceptedLowers` timing is gone with the file split.

(first pass: pass; it found 5882 uncovered and added `wider-structs.ista`)
REVIEW: p3d recheck: APPROVE (recorded). All findings fixed:
- suffix-renamed decls 5650→267 (the rest are distinct aliases);
- ch08 20k→14k lines, largest file 387;
- the preamble-collision splits are merged;
- TS duplicates in associated-and-constraints/union-traits deleted;
- 5882 covered by wider-structs.ista;
- the settling case is back in the suite with no 5406;
- Qp3d-1 recorded.

Nit, no action needed: 5 `-N` files remain (endless-instantiation struct-conditions-2..5,
union-conformance as-call-…-2). If keeping them apart is deliberate (endless-search diagnostics per
program), a semantic name instead of -N would say why.

(first pass: changes required:
- preambles copied per case with suffix renames;
- one file per assertion;
- TS duplicates;
- 5882;
- incidental-warning wholes.)
BUGS: B600, in the tracker.
- An update copy `struct{...s, x: 5}` of a value under a shape is refused with 5212, though §8.6
  allows it under `exactly`.
- Known-bug file: `06-shapes/update-copy.ista`.
SPEC QUESTIONS: Qp3d-1 (declared struct into an anonymous struct type).
RISK:
- The merged files were checked to reproduce each case's diagnostics alone and batched, but the
  batching layout is new.
- The lead's merge verify is the first full-suite run.
- Watch `test/conformance/04-types/` and `08-…`, which other P3 phases also add files to.

REOPEN (format.test.ts on the task branch):
- Two ch08 files failed only the round trip's tree comparison, on canonical rewrites the formatter
  makes and the comparison didn't read:
  - bare `keyof S` printed as `keyof(S)`;
  - a binder's bare `T: _`, which the formatter leaves out. That file tests that `_` asks
    nothing (§8.5), so the source keeps it.
  - `format.test-kit.ts` `asFormatted` now reads both as formatted, as P3a's fix did for `any` and
    braces.
- `question-budget.ista`'s `Deep`, 120 nested tuples on one line, broke past the width when
  formatted. It is now written through `N4`/`N16`/`N64` aliases that expand to exactly it; its
  markers are unchanged.
- `format.test.ts` and the ch08 slice are green (1812 tests).
