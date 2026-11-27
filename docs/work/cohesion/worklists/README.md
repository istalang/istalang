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

These lists reconcile the four research reports against `tsm.json` as committed in phase 0 (main `339d9e1b3`, scan: 376 misplaced, 37 crowded, 68 wide). Every residual hit is placed in exactly one list, as a FIX step or an ENCODE entry. Each list was replayed on a scratch copy, and its homes then scanned clean.

| Phase | List | Homes |
|---|---|---|
| 1 | [phase-1.md](phase-1.md) | vocabularies: syntax by construct, tokens, `entities/`, `program.ts`, `memo/`, well-known |
| 2 | [phase-2.md](phase-2.md) | checker `types/`, `resolution/`, `rules/` |
| 3 | [phase-3.md](phase-3.md) | checker root, `wiring/`, `contexts/`, `surface/`, `lookup/`, `desugaring/`, `constructs/`, `diagnostics/` |
| 4 | [phase-4.md](phase-4.md) | compiler outside the checker and phase 1, `foundation/` |
| 5 | [phase-5.md](phase-5.md) | runtime, stdlib, definition, codegen, live, editor, formatter, cli, project, and `src` itself |

## tsm.json entries

Each phase adds its list's ENCODE entries to `tsm.json` in the commit that makes them true, each with its reason as a comment. A phase's own homes then scan clean when it lands, and phase 6 only switches `check` on and adds the scan to verify.

- An entry for a file goes in with the phase that owns the file's folder. Every syntax, `entities/` and `program/` contract belongs to phase 1, every `definition/` contract to phase 5. A list that cites another phase's entry doesn't add it again.
- tsm's `move`, `move-symbol` and `merge` rewrite the paths in `tsm.json`, but not in `docs/work/` or `docs/audit/` (its `mentions-exclude`). So the lists keep the paths they were written against, and a later phase maps a path through the earlier phases' reports.
- `.dependency-cruiser.mjs` derives `checkerSurface` from `tsm.json`'s checker contracts outside `contexts/`. A new surface file is listed in `tsm.json` only.

## Rulings on the lists' conflicts

| Raised in | Conflict | Ruling |
|---|---|---|
| 2 C1, 3 | `heldTypes`: move into `reach.ts`, or stay in `value-walk.ts` | Stays in `value-walk.ts`. |
| 2 C2 | `namesMemberParameter` out of `struct-keys.ts` | Moves (phase 2), bringing `struct-keys.ts` to 10 exports. |
| 2 C3 | `reach.ts` destination | `rules/reach.ts` (decisions.md). Phase 3's surface regroup leaves it out. |
| 2 C4 | `program-sendability.ts` destination | `types/traits/derived/`. |
| 2 C5, 3 | `rules=16` | Phase 2 encodes it. Phase 3 removes it, once its moves leave `rules/` at 10 entries. |
| 2 C6, 3 | rows cleared by phase 2's units | Phase 3 doesn't encode them again. |
| 2 C7, 3 K7 | `Lifetimes` (`rules/lifetimes/lifetimes.ts`) | `module-checks.ts` becomes a root (phase 3): it composes every module-level check. |
| 2 | `types/type` at 24 entries | Phase 2 groups the function-type files (`function-types`, `function-qualifiers`, `function-slots`, `futures`, `mark-orders`) into `types/type/functions/` and sets `max-entries-for` to the count that results. |
| 2 | `candidates.ts` at 13 exports | `max-exports-for` 13. Splitting it would either export its private helpers or create a runtime cycle. |
| 3 K1 | `named-functions`, `named-candidates` | Phase 3 moves them into constructs, where their users are. Phase 2 leaves them where they are. |
| 3 K4, K5 | `constructors-of.ts` out of `types/algebra`; `checkGetter` into `declarations/functions/` | As phase 3 lists them. |
| 1, 3 K8 | `constantTextOf` | Moves to the checker's desugaring folder (phase 1), and phase 3's move of `desugaring/` takes it along. |
| 1 | `scanner/characters.ts` | Moves into syntax as part of the token vocabulary (phase 1). It is not a contract. |
| 1 | `conformance.ts` would reach 401 lines | Phase 1's step 7.1 moves the one helper it names, as its list says. |
| 4 | root on `lowering/functions/index.ts` | Removed: it hid `code-entry.ts`'s second user. |
| 4, 5 X1 | `definition/` contracts | Phase 5 adds them all, at its own paths. Phase 4 drops its six definition contract rows. |
| 1 | `needsLeadingComma` (`parse.ts`) under a formatter home | Phase 5's list covers it. |
