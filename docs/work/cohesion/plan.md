---
description: plan for the second cohesion reorganization and the cohesion check in verify (tsm.json + `tsm cohesion --check`); read before moving units, regrouping folders or editing tsm.json
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, refactor, plan, tooling]
---

# Cohesion 2: reorganize, then hold it in verify

**Approved 2026-11-27 (D1 yes, D2 wait for the tsm flags).** Input: [report.txt](report.txt) (main `2be83dce4`: 1068 files, 564 misplaced exports, 40 crowded folders, 70 wide files). Four researchers triaged every hit into FIX (move, merge, split, regroup) or ENCODE (a `tsm.json` root, contract or exception). Their reports in [research-raw/](research-raw/) are the work lists. [decisions.md](decisions.md) holds the cross-report rulings and the open decisions.

Goal: `tsm cohesion --check` passes on `src/` with a `tsm.json` whose every entry has a stated reason, and `npm run verify` runs it. Every step is structural: no behaviour changes.

## Process

Four structural partitions in worktrees, then one integration phase. The checker is one tree, so its two halves run one after the other. The other partitions own disjoint trees and run in parallel with the checker. Most edits are tsm commands, so a partition replays its recorded operations on the new main instead of hand-merging import conflicts ([decisions.md](decisions.md) §Replay). There is no QA, because nothing changes behaviour: typecheck, the build and the full test suite in my verify gate each merge. A cold reviewer root is forked once per partition, and its last fork does the merge review.

| Phase | Scope (work list) | Runs | Acceptance (falsifiable) |
|---|---|---|---|
| 1. Checker: types, resolution, rules | [checker-b.md](research-raw/checker-b.md) | parallel with 3 and 4 | Every FIX row is applied or reported as a deviation. A scan shows only hits the report marks ENCODE under these homes, and no folder there has more than 10 entries unless the report names it as an exception. Typecheck, lint, knip, build and `test:std` are green. |
| 2. Checker: constructs, wiring, surface, contexts, lookup, desugaring | [checker-a.md](research-raw/checker-a.md) | after 1 | Same criteria, for its homes. |
| 3. Compiler (rest) and foundation | [compiler.md](research-raw/compiler.md) | parallel | Same criteria, plus the split of the syntax vocabularies by construct (D1). |
| 4. Runtime, definition, stdlib, editor, formatter, cli | [rest.md](research-raw/rest.md) | parallel | Same criteria. |
| 5. Encode and enforce | the four §5 proposals | after 1–4 | `tsm.json` holds the merged encoding for the final tree; `tsm cohesion` exits 0 with `check` on; `npm run verify` runs it; architecture.md, docs/reuse and done/cohesion/README.md match the tree. Merge review is clean. |

In-scope cleanup rides with each partition: unused exports, dead config entries, files over 400 lines that it touches, and duplications its report names. Behaviour-level fixes go to the [tracker](../tracker.md).
