---
description: cohesion 2 work lists — index, the rulings on the conflicts the lists raise, and who adds which tsm.json entries; read before executing any phase-N.md here
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, worklist]
---

# Cohesion 2 work lists

These lists reconcile the four research reports against `tsm.json` as committed in phase 0 (scan: 376 misplaced, 37 crowded, 68 wide). Every hit left after phase 0 is placed in exactly one list, as a FIX step or an ENCODE entry. Each list was replayed on a scratch copy, and its homes then scanned clean. The report rows that phase 0's `tsm.json` already clears are in [phase-0-ledger.md](phase-0-ledger.md). Where reports conflicted, the ruling is written into the list that executes it, in its Conflicts section.

| Phase | List | Homes |
|---|---|---|
| 1 | [phase-1.md](phase-1.md) | vocabularies: syntax by construct, tokens, `entities/`, `program.ts`, `memo/`, well-known |
| 2 | [phase-2.md](phase-2.md) | checker `types/`, `resolution/`, `rules/` |
| 3 | [phase-3.md](phase-3.md) | checker root, `wiring/`, `contexts/`, `surface/`, `lookup/`, `desugaring/`, `constructs/`, `diagnostics/` |
| 4 | [phase-4.md](phase-4.md) | compiler outside the checker and phase 1, `foundation/` |
| 5 | [phase-5.md](phase-5.md) | runtime, stdlib, definition, codegen, live, editor, formatter, cli, project, and `src` itself |

## tsm.json entries

Each phase adds its list's ENCODE entries to `tsm.json` in the commit that makes them true, each with its reason as a comment. A phase's own homes then scan clean when it lands, and phase 6 only switches `check` on and adds the scan to verify.

- An entry for a file goes in with the phase that owns the file's folder. Every syntax, `entities/` and `program/` contract belongs to phase 1, every `definition/` contract to phase 5, except the six that phase 4 adds (phase-4.md E7–E12). A list that cites another phase's entry doesn't add it again.
- tsm's `move`, `move-symbol` and `merge` rewrite the paths in `tsm.json`, but not in `docs/work/` or `docs/audit/` (its `mentions-exclude`). So the lists keep the paths they were written against, and a later phase maps a path through the earlier phases' reports.
- `.dependency-cruiser.mjs` derives `checkerSurface` from `tsm.json`'s checker contracts outside `contexts/`. A new surface file is listed in `tsm.json` only.

## Conventions

- A phase that executes a step differently records it in its own list and updates every later list that names the paths involved, in the same commit.
- Run every tsm call with `-q`, then review the `mention` rows it prints. Check `docs/reuse/*`, `docs/arch/architecture.md` and `src/compiler/AGENTS.md` too, plus whatever hand edits the step names.
- `tsm.json` keeps `docs/work/**` and `docs/audit/**` out of the path rewrites that `move`, `move-symbol`, `merge` and `rename` make, so pass no `--mentions-exclude`.
- Give every new file a `--banner` (each step gives its gist), or write one by hand after a `move-symbol`. Delete any file a `move-symbol` leaves empty.
- A namesake `*.test.ts` or `*.test-kit.ts` moves in the same `tsm move` as its file.
