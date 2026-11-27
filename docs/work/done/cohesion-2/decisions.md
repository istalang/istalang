---
description: cohesion 2 — rulings where the four research reports overlap or disagree, the approved decisions, the replay discipline for parallel partitions, and per-partition verification; read with plan.md before executing a cohesion phase
owner: tech-lead
status: archived
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, refactor, plan]
---

# Cohesion 2: rulings and decisions

## Approved 2026-11-27

- **D1. Split the syntax vocabularies by construct** (compiler.md S1). Today, a construct's syntax nodes sit either in a file of their own (`calls.ts`, `lambdas.ts`, `literals/`) or among the 42 nodes of `syntax/expressions/index.ts`, and `TypeMatch`'s nodes and readings live in two different files. Splitting resolves that double standard and removes five wide files. Approved: yes. It is phase 1.
- **D2. tsm flags.** These shipped on 2026-11-27 (ts-refactor `2d4ec24`), along with a whole-project scan that now takes 3.4 s:
  - `--unit <glob>`, matching files or folders. A unit is judged whole: its home is the common folder of all its exports' users. A file is a cohesive module; a folder is a feature kept whole across layers.
  - `--max-exports-for <glob>=<n>`.
  - JSONC in `tsm.json`, so each reason sits beside its entry.

## Rulings

- **Scan scope:** `src/` only. `test/`, `scripts/` and `*.bench.ts` are excluded (rest.md §1.0).
- **Contracts are listed per file**, each with its reason. A glob is used only where every file it matches is a vocabulary. A FIX row inside a contract area (for example in `types/type/`, `syntax/` or `definition/values/`) stays a FIX.
- **One source for checker contracts and surface.** Superseded in phase 6: once tsm reported unneeded entries, the surface list could no longer live in `tsm.json`, since tsm needs none of it. Its one home is `checkerSurface` in `.dependency-cruiser.mjs`, and `tsm.json` lists only what the scan needs. Don't move it back.
- **Who moves what:** the phase whose work list holds the row. A move's destination must satisfy depcruise after every later phase too. So `surface/reach.ts` goes to `rules/reach.ts`, the lowest layer serving `rules/parametricity` and the expansion check. It does not go into `rules/expansion/`.
- **`foundation/diagnostics/render.ts` stays in foundation**, as a per-file contract. `runtime/testing/testing.test-kit.ts` and `test/examples.test.ts` also use it.
- **Engines filed below their only users** (checker-a D2) move up to the common folder of those users. That means `equality.ts`, the getter reads of `rules/getters.ts`, and `rules/agreement.ts` with `open-agreement.ts`. `rules/narrowing/` becomes `constructs/narrowing/`, since both expressions and statements use it; `contexts/narrowing.ts`'s banner is edited to match.
- **`wiring/program/` entry tables** (checker-a D4) move beside their rules. `--root` is set only on the coordinators checker-a §5 lists.
- **`types/type/`:** the lower-churn option. `primitives` and `computed` stay at its root, and the folder gets a size exception. Phase 0 states which of checker-b's splits of this folder remain.
- **`snapshot/` under `host/`:** `hearsNothing` moves into `restore.ts`. **`definition/operands.ts`** is split into frame-local operands and table ids. **`lsp/providers/`** gets an `edits/` sub-folder.
- **Rows the reports disagree on** (`heldTypes`, `namesMemberParameter`, and the like): phase 0 decides each one in the work lists.
- **Scan cost:** the whole-project scan runs in verify, in about 4 s. A scan limited to some paths miscounts users, so it is not used.
- **tsm in verify:** verify runs `tsm cohesion` when a global `tsm` is on `PATH`, and skips it without failing otherwise (`if command -v tsm >/dev/null; then tsm cohesion; fi`: a failing scan still fails verify when tsm exists). Nothing is vendored and there is no devDependency (user, 2026-11-27).
- **tsm.json entries:** each phase adds the ENCODE entries its moves make true, in the same commit (phase 0's deviation). Phase 6 turns `check` on and adds the scan to verify. The scan reports any entry that covers no hit, so an entry that is no longer needed fails verify.

## Replay

A partition records all of its edits in one replay script outside the repo, in order. tsm commands make the moves, merges and splits; any edit tsm can't make is stored as a patch the script applies. When main moves, the partition rebuilds from the new main by running the script, rather than resolving import conflicts by hand. A replay that runs unchanged needs only re-verification. A replay that needed a script change also needs a re-review of that change.

## Verification per partition

Each partition runs typecheck, `biome ci` against cloned `node_modules`, `depcruise src`, knip, `build` and `test:std`. It also runs one whole-project scan, which must have no hit that main lacks. A fork of the reviewer root reviews the partition. I then run `npm run verify` on the branch and fast-forward main. Merge order follows the table in plan.md; within a wave, the first branch ready merges first.
