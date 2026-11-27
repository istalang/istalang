---
description: plan for the second cohesion reorganization and the cohesion check in verify (tsm.json + `tsm cohesion --check`); read before moving units, regrouping folders or editing tsm.json
owner: tech-lead
status: archived
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, refactor, plan, tooling]
---

# Cohesion 2: reorganize, then hold it in verify

**Done 2026-11-27.** Revision 2 was approved the same day (D1 yes; the tsm flags of D2 shipped). Each phase's execution and deviations are recorded in [worklists/](worklists/); the scan in verify and the rules for editing `tsm.json` are in [../cohesion/README.md](../cohesion/README.md). Input: [report.txt](report.txt) (main `2be83dce4`: 1068 files, 564 misplaced exports, 40 crowded folders, 70 wide files). Four researchers triaged every hit into FIX (move, merge, split, regroup) or ENCODE (a `tsm.json` entry). Their reports are in [research-raw/](research-raw/). [decisions.md](decisions.md) holds the rulings that override them.

Goal: `tsm cohesion --check` passes on `src/` with a JSONC `tsm.json` in which every entry has its reason beside it, and `npm run verify` runs it. A contract is listed per file; a glob is used only where every file it matches is a vocabulary. Every step is structural: no behaviour changes.

## Process

The encoding comes first, because which flags tsm offers decides whether a row is FIX or ENCODE. Then the high-fan-in vocabulary splits land alone, so later partitions replay over them only once. Then the checker (two halves, one after the other) runs in parallel with the two other partitions, each in a worktree, each replaying its recorded operations when main moves ([decisions.md](decisions.md) §Replay).

There is no QA, because nothing changes behaviour. Typecheck, the build and the full suite in my verify gate each merge. A fork of the reviewer root reviews each phase. A fresh cold reviewer does the merge review.

| Phase | Scope | Runs | Acceptance (falsifiable) |
|---|---|---|---|
| 0. Encoding and work lists | The tsm.json schema, agreed with solu (D2); one source for which checker files are contracts and surface (decisions.md); the four reports reconciled into one work list per phase | first | Every report row appears in exactly one work list: as FIX with its phase, or as ENCODE with a flag tsm ships and its reason. Superseded rows are marked. |
| 1. Vocabularies | D1's syntax split by construct, and the other high-fan-in splits in compiler.md (`memo/`, `entities/`, `program.ts`, the well-known split, tokens into syntax) | after 0 | Its work list is applied. A whole-project scan has no hit that main lacks. Typecheck, lint, knip, build and `test:std` are green. |
| 2. Checker: types, resolution, rules | work list 2 (from checker-b.md) | after 1, parallel with 4 and 5 | Same criteria. |
| 3. Checker: the rest | work list 3 (from checker-a.md) | after 2 | Same criteria. |
| 4. Compiler (rest) and foundation | work list 4 (from compiler.md) | after 1 | Same criteria. |
| 5. Runtime, definition, stdlib, editor, formatter, cli | work list 5 (from rest.md) | after 1 | Same criteria. |
| 6. Enforce | `tsm.json` for the final tree; `cohesion` added to verify | after 2–5 | `tsm cohesion` exits 0; verify runs it; architecture.md, docs/reuse and done/cohesion/README.md match the tree; the merge review is clean. |

Each phase updates the depcruise rules and docs for its own moves in the same commit, as AGENTS.md asks. Phase 6 does only a final consistency pass. In-scope cleanup rides with each partition: unused exports, dead config entries, files over lint's 400-line limit that it touches, and duplications its work list names. Behaviour-level fixes go to the [tracker](../tracker.md).
