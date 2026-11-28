---
description: P18 packages K1 phase review (module ids as canonical paths) — read before fixing K1 or starting K2
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, review, K1]
---

# Review: phase K1 (reviewer mepu)

```
REVIEW: phase K1
VERDICT: changes required (one small must-fix; rest is debt and nits)
```

This is a second opinion, not a set of instructions. Check each finding yourself and decide.

**Diff note:** `packages..HEAD` (two dots) compares branch tips. `packages` has moved on
(706f3bd77, `compareOrdered` and sharing rivals), so that diff shows 706f3bd77 *reverted*: the new
`byCodeUnits`, `ordinal`, `compare` and the `sharing.ts` grouping removal. They are not K1's.
I reviewed `packages...HEAD` (merge base). Rebase before merging. `git merge-tree` is clean.

## QUALITY — must fix

1. **One representation per meaning; make illegal states unrepresentable.** `qualifiedName`
   (`foundation/language/well-known/index.ts`) takes `{ module, name }`. Two shapes reach it, each
   with a different meaning for `module`:
   - `WellKnownDeclaration.module` is a role name (`'prelude'`).
   - `DeclaredName.module` is a canonical path (`/std/prelude`).

   So `qualifiedName(wellKnown.optional)` still typechecks and silently gives the pre-K1 spelling
   `prelude.Optional`. K1 found every such call site by hand (→ `wellKnownName`). The next caller
   gets no help from the compiler. The ad-hoc `knownTypeKey({ module: 'prelude', name: 'Error' })`
   in `stdlib/runtime/natives.ts` has the same problem.
   Fix: rename the well-known field to what it is (`role`, since `program.roles[...]` is what reads
   it). The wrong call then fails to compile, and `wellKnownName` stays the only way from a role to
   a name.
   - Cost if unfixed: a key or trace in the wrong spelling, with no failing type and possibly no
     failing golden.

## QUALITY — filed as debt

1. **DRY.** The canonical path roots have three homes:
   - `/std/` in `std-paths.ts`
   - `/pkg/` in `module-ids.ts`
   - `/pkg` and `/std` again as `CopyPath` in `packages/paths.ts` (K3)

   K2 derives `package: CopyPath` from the id, which is exactly where these meet. → **Q158** (K2).
2. **Normalize at construction.** `projectModuleId` takes any string. The file loader deliberately
   mints `/pkg/../x` for an import that climbs out of the root (file-loader.ts banner), but
   proposal 18 forbids climbing out of the package. → **B213** (K2). Drop that banner sentence when
   it lands.

## Nits (readability)

- `module-ids.ts:44,49`: `stdModulePath('')` is used as the prefix. Name a root constant, like the
  `projectRoot` beside it (covered by Q158).
- `native-keys.ts` `nativeKeysOf`: the `type` and `function_` parameter renames read badly. The
  outer parameter could stay `module` and the path could be `path`.
- `ServedProject` lives in `providers/provider.ts`, and `lsp/diagnostics.ts` now imports from
  `providers/` to get it. `locations.ts#documentOffset` repeats its shape inline. Move it beside
  `Documents` in `locations.ts` and use it in both.

## Questions (may be load-bearing)

- `unnamedModuleId(uri)`: `ModuleId` now means either a canonical path or an editor URI, told apart
  by a leading `/`. That's fine while unsaved buffers never reach a Definition. Is that guaranteed
  by construction, or only by "the editor never builds"?
- `stdNameOf` survives (`locations.uriOf`, `stdlib-loader`, test kits). The original K1 criterion
  said it goes, and the amended one is silent. Every remaining use derives from the id, so I'd keep
  it, but the phase table should say so.

## CORRECTNESS

Nothing beyond B213. The Definition stores only `ModuleId`s (`tables.ts` `sourceModule.id`), and
`build.test`/`project.test` cover the two-directories criterion.

## ARCHITECTURE DOC

`architecture.md` and `definition.md` are updated and accurate. These are stale:
- `design.md` C1 says "K1 … keeping today's spellings. K2 respells".
- `phases.md` row K1 says "every golden is byte-unchanged".

Both contradict the amended plan. Update them to the amended criteria.

## Root cause

A module is named in three vocabularies: role name, std name and canonical path. All three are bare
`string` below `compiler/program`, because `ModuleId`'s brand lives above `foundation` and
`definition`. So keys, well-known names and natives convert by convention (`stdModulePath`,
`wellKnownName`, `nativeKeysOf`, `stdModuleId`), not by type. That is why must-fix 1 and Q158 exist.
A small foundation home for the canonical-path vocabulary (the roots and a branded path) that
`ModuleId`, keys and `CopyPath` build on would turn these conventions into type errors, and would
remove the parallel copies. K2 is the cheap moment, since it touches every one of these.

## Re-review: 0694a12fb (delta, against `packages...HEAD`)

```
VERDICT: approve with debt
```

As before, check this yourself. It is a second opinion.

- **Must-fix 1: resolved.** `WellKnownDeclaration.role` replaces `module`, so
  `qualifiedName(wellKnown.x)` no longer compiles, and `wellKnown.error` replaces the ad-hoc
  literal.
- **Q158: paid.** `stdRoot` and `packageRoot` now live only in `path-segments.ts`. `module-ids.ts`,
  `std-paths.ts` and `packages/paths.ts` all import them, and no literal `/std` or `/pkg` is left in
  `src`. The prefix trick is gone (`stdPrefix`, `projectPrefix`).
- **Nits: resolved.** `nativeKeysOf` names its path parameter `path`, and `ServedProject` sits
  beside `Documents` in `locations.ts`.
- **Still open: B213.** Climbing above the root is unchanged: the `file-loader.ts` banner still
  says "keeps the `..`". Its tracker row was dropped with the rebase, so I re-added it to the
  worktree's `docs/work/tracker.md` (uncommitted). Keep it in the commit, or pay it in K2.
- **Still stale:**
  - `phases.md` row K1 still says "keeping today's spellings", that `stdNameOf` is gone, and that
    the goldens are byte-unchanged.
  - `design.md` C1 still says "K1 … keeping today's spellings. K2 respells".

  Both contradict what K1 now does. Update them to the amended criteria before merging.
