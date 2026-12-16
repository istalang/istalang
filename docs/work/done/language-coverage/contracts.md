---
description: surfaces shared between language-coverage partitions — bug id blocks, shapes of shared append-only files, ownership of existing test files; read before touching a file another phase may touch
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [plan, contracts, testing, conformance]
---

# Contracts: language coverage

Amendments come to the lead, who decides and broadcasts them.

## Bug id blocks

A phase files tracker rows (`docs/work/tracker.md`, one row each, appended in id order inside its
block) only with ids from its own block. The tracker's highest id at planning is B269.

| Phase | Ids | Phase | Ids |
|---|---|---|---|
| p1a | B300–B349 | p3e | B650–B699 |
| p1b | B350–B399 | p3f | B700–B749 |
| p2 | B400–B449 | p3g | B750–B799 |
| p3a | B450–B499 | p3h | B800–B849 |
| p3b | B500–B549 | p3i | B850–B899 |
| p3c | B550–B599 | p4a | B900–B949 |
| p3d | B600–B649 | p4b | B950–B999 |
| | | p5 | B1000–B1049 |

Before filing, a phase searches the tracker for the same bug; a duplicate gets a note on the
existing row, not a new id.

## Shared append-only files

Each holds one entry per line, grouped under a `// ch NN` (or `## ch NN`) heading per chapter, sorted
within it. A phase only deletes the lines its tests cover, wherever they are filed; it never moves
or re-adds a line. The lead resolves the merge conflicts this makes (ratchet seeds were grouped by
catalog, not by the rule's chapter).

- `test/conformance/uncovered-codes.ts`: `[code, 'reason'],` entries in one exported array, sorted by code within its chapter group (a code belongs to the chapter whose section states its rule).
- `test/conformance/uncovered-sections.ts`: `['<chapter>/<section>', 'reason'],` entries, the same way.
- `docs/work/language-coverage/spec-questions.md`: one `## Q<phase>-<n> · §<section> · <title>`
  per question (example program, readings, recommendation), under the phase's `# <phase>` heading.
- `test/conformance/combinations/`: P2 owns the engine. P4a owns contexts and grids, and with them
  the shared vocabulary `holding.ts` (kinds, holders, events, `canRun`) and the `cases` exports;
  P4b owns equivalence sets and reads that vocabulary without editing it (a term it needs goes to
  the lead). Each adds files, never edits the other's.

## Ownership of existing TS test files

Each TS test file with language-level cases (`design.md` §1's move rule) is owned by exactly one
P3 phase, listed in `research/test-ownership.md`. The owner moves every language-level case of the
file, into whichever sections they test, and deletes them from the file (the whole file if nothing
stays). A phase never edits a file another phase owns. P5 owns whatever remains afterwards.

Conformance sections: a phase creates and edits files only under its own chapters' folders, except
for sections receiving cases moved from its owned files. Into those it only adds new files,
never editing a file another phase created. Merging them with the section's own files is the
merge review's call.
