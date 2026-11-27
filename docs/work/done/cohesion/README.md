---
description: cohesion by feature — the `tsm cohesion` check in verify, what each `tsm.json` key encodes and the rules for editing it, and the two reorganizations that got the scan to zero; read before moving a unit, splitting a folder, deciding where a helper belongs, or editing tsm.json
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, refactor, research, architecture]
---

# Cohesion by feature

AGENTS.md: folders are by feature, and inside a phase by language construct. A unit serving one consumer belongs beside that consumer, not beside other units of its kind (`*-types.ts`, `helpers`, `records`, a `rules/` grab-bag).

**The case that surfaced it (Q42, 2026-11-06; paths as they were then).** The body-facts table (now `compiler/checker/wiring/body/facts/`) was the only user of:
- eight pass-join functions in `lookup/pass-views.ts`;
- `RecordedBody` with its types in `body-records.ts`;
- `instantiatedRead` in `checked-field.ts`;
- all of `types/instantiation.ts`.

Moving them into the folder made the table readable in one place. The scan below showed it was a pattern, and `plan.md` (this folder) reorganized the tree by feature. `folders-plan.md` then regrouped wide folders and the loose files beside sub-folders. A second pass (`docs/work/done/cohesion-2/`, 2026-11-27) took the scan to zero and put it in verify.

## The scan

`npm run cohesion` runs `tsm cohesion` (ts-refactor) when a `tsm` is on `PATH`, and `npm run verify` runs it; without `tsm` it is skipped. The repository's `tsm.json` holds every flag, so the plain command is the whole check, and `check: true` makes any violation fail the build. Its rules:
- **Misplaced exports:** every user of an export sits under one folder (their deepest common folder), and the export doesn't live there.
- **Misplaced units:** the same, for a file or folder listed as a unit, judged whole.
- **Crowded folders:** more than 10 files and sub-folders directly inside a folder.
- **Long files:** more than 500 lines of code (lint holds files to 400 lines anyway).
- **Wide files:** more than 10 exports in a file.

## Triage: `tsm.json`

A hit is fixed by a move, merge, split or regroup, or it is encoded in `tsm.json`, beside a comment giving its reason. Each kind of keep has one key:

| Kind of keep | Key |
| --- | --- |
| contracts and vocabularies (`syntax/`, `definition/`, `foundation/`, the checker's `surface/` and contexts), layer entry points (`compile.ts`), package exports | `contract`, listed per file; a glob only where every file it matches is a vocabulary |
| coordinators and apps (cli commands, lsp providers, the checker's wiring, construct dispatchers) | `root`: their imports decide no home |
| one function of a cohesive module; a feature folder kept whole across layers | `unit`, a file or a folder (spelled with a trailing `/`) |
| a folder whose entries are each one feature or layer | `max-entries-for` |
| a file that is one vocabulary | `max-exports-for` |
| tests, test kits, sweeps, benches, `test/`, `scripts/` | `exclude` |

Rules for editing it:
- Add an entry only when a scan shows the hit it covers. The scan itself reports an entry that decides nothing (`unneeded entries`) as a violation; remove such entries one at a time and rescan, since two overlapping entries can each look unneeded alone.
- Prefer a fix to an entry. A `unit` or a folder-wide glob turns per-export detection off inside it, so it must not hide a misplacement a regroup made.
- What later phases may import of the checker is `checkerSurface` in `.dependency-cruiser.mjs`, not a `tsm.json` list: a contract here says only that the scan needs it.
- `tsm move`, `move-symbol` and `merge` rewrite the paths in `tsm.json`; never hand-edit a path there.

## Before and after

| Scan | Commit | Misplaced | Crowded | Wide |
| --- | --- | --- | --- | --- |
| pass 1, before (`tsm-cohesion.txt`) | `5a8a7a36` | 255 | 23 | 43 |
| pass 1, after (`tsm-cohesion-after.txt`) | `2633776b` | 319 | 4 | 44 |
| folder shape, after (`tsm-cohesion-3.txt`) | `b08bbe5a` | 337 | 2 | 44 |
| pass 2, before (`docs/work/done/cohesion-2/report.txt`, no `tsm.json`) | `2be83dce4` | 564 | 40 | 70 |
| pass 2, after (with `tsm.json`) | main, 2026-11-27 | 0 | 0 | 0 |

Pass 1's counts rose because sub-folders made homes deeper. Pass 2 fixed what it could and encoded the rest, so the numbers now mean "new since the triage".
