---
description: cohesion 2 — rulings where the four research reports overlap or disagree, open decisions, the replay discipline for parallel partitions, and per-partition verification; read with plan.md before executing a cohesion phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, refactor, plan]
---

# Cohesion 2: rulings and decisions

## Approved 2026-11-27 (defaults)

- **D1. Split the syntax vocabularies by construct** (compiler.md S1). Today, a construct's syntax nodes sit either in a file of their own (`calls.ts`, `lambdas.ts`, `literals/`) or among the 42 nodes of `syntax/expressions/index.ts`, and `TypeMatch`'s nodes and readings live in two different files. Splitting resolves that double standard and removes five wide files. Every syntax importer changes. **Recommended: yes.**
- **D2. tsm flags.** I have asked solu for `--whole-file <glob>` (judge a cohesive module as one unit) and `--max-exports-for <glob>=<n>`. Without them, about 75 "one function of a cohesive module" hits and about 15 single-vocabulary wide files could pass only by being mislabelled `contract`, or by raising the global export limit. **Recommended: phase 5 waits for the flags, and phases 1–4 do not need them.**

## Rulings (decided)

- **Scan scope:** `src/` only. `test/` and `scripts/` are excluded, because their users are excluded tests or dev tools outside the layers (rest.md §1.0). `*.bench.ts` is excluded too.
- **Who moves what:** the partition whose report proposes a move makes it. The two checker phases run one after the other, so their cross-folder proposals compose. For example, phase 1 moves `surface/reach.ts` into `rules/expansion/`, and phase 2 then moves `rules/expansion/` under `constructs/declarations/`.
- **`foundation/diagnostics/render.ts`:** it moves into `cli/report.ts` (phase 3), because terminal rendering belongs to the app and the CLI is its only user. It is not a contract.
- **Engines filed below their only users** (checker-a D2): they move up to those users. That covers `equality.ts`, the getter reads of `rules/getters.ts`, `rules/narrowing/` and `rules/agreement.ts` with `open-agreement.ts`. Cohesion wins over layer position, so no exceptions are needed.
- **`wiring/program/` entry tables** (checker-a D4): the disposals, kinds, resolved-types and sendability tables move beside their rules. `--root` is set only on the true coordinators that checker-a §5 lists, not on all of `wiring/`.
- **`types/type/`:** the lower-churn option. `primitives` and `computed` stay at the root, and phase 5 encodes `types/type=<n>`. Moving `primitives` alone would rewrite 203 importers for little gain.
- **`snapshot/` under `host/`:** `hearsNothing` moves into `restore.ts` (rest.md ND 4).
- **`definition/operands.ts`:** split it into frame-local operands and table ids (rest.md ND 1).
- **`lsp/providers/`:** add an `edits/` sub-folder, with no folder-size exception.
- **Contracts and roots:** phase 5 merges the four reports' §5 lists, deduplicates them and rewrites them for the final tree. It keeps a contract only where it covers a hit or follows a rule stated in architecture.md.

## Replay

A partition makes its edits as tsm operations (`move --batch`, `move-symbol`, `merge`, `banner`, `add-symbols`) and records them in one script outside the repo. Hand edits are kept to banners and docs. When main moves, the partition rebuilds its branch from the new main by replaying the script, rather than resolving conflicting import blocks by hand. Its commits are one per step and structural only, in the order of the script.

## Verification per partition

Each partition runs typecheck, `biome ci` against cloned `node_modules`, `depcruise src`, knip, `build` and `test:std`. Before the review, it runs one whole-project scan with the flags its report assumes. The reviewer is a fork of the cold root reviewer. After the fixes, I run `npm run verify` on the branch and fast-forward main.
