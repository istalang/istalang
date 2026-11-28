---
description: cold phase review of packages K2 (import paths, formatter simplification, migration) — read when changing import-paths.ts, the loaders or the rewrite pass
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, review]
---

# K2 phase review (gazi)

REVIEW: phase K2 (paths, C2) — diff d2dad9164..HEAD
VERDICT: approve with debt (one must-fix, small)

> Second witness, not authority: validate each point yourself and decide.

The core shape is right: one home for path syntax (`import-paths.ts`), one normal form, one
resolver both loaders share (`importedModuleId`), std/project disjoint by root so the old
ambiguity case is gone by construction instead of guarded. Formatter simplification is a pure
function of (importer, text) and stays inside the formatter's facts seam, as C2 asked.

## QUALITY — must fix

1. **One representation per meaning / Contain complexity: "a file no path can name" has no
   single meaning.** Once `moduleIdOfFile`/`locateFile` return `undefined` for a file whose name is
   no segment (`my notes.ista`, `.draft.ista`, `@x.ista`), each caller handles that case its own way:
   - `loadProject` (project.ts:140) files it under `unreadable`, and the CLI reports
     `ista: no such file: my notes.ista` (report.ts:30). That is false, and since
     `findProjectSources` still lists the file, plain `ista fmt` / `run` / `test` now exits
     `couldNotRun` for the whole project because of one oddly named file.
   - the LSP (locations.ts:60) treats the same file as an unnamed buffer;
   - the test kit (`moduleIdIn`) treats it as unreachable.
   
   cost if unfixed: a misleading error in every CLI command, and three behaviours for one fact that
   K3–K6 will inherit. Fix at the owner: either `findProjectSources` skips files no module path
   can name (they are not sources), or `Project` reports them as their own kind with a true message.
   Then the CLI and the LSP agree. I read this from the code and did not run it, so reproduce it
   with a temp project before acting.

## QUALITY — filed as debt

(No tracker writes from me, since I have no ticket ids in this worktree. Leza, please file these
in `docs/work/tracker.md` if you accept them.)

1. **DRY: where a package ends is decided in two places.** `packageOf` (import-paths.ts) decides
   which segments are the package, but `moduleIdOf` (module-ids.ts) checks "is a module, not a
   package" with its own `segments.length > 1`. Both hard-code one-segment packages, and `Mount` in
   `src/packages/paths.ts` already has two (`/lib/forms`). When mounts reach resolution,
   `/lib/forms` would pass `moduleIdOf` as a module. `moduleIdOf` should ask the same
   `packageOf` that `resolvedImportPath` asks ("has segments beyond its package").
2. **Single representation: the canonical path goes from string to segments and back several
   times.** `resolvedImportPath` returns a string. `importedModuleId` → `moduleIdOf` parses it again
   with `importPathOf` and spells it again to check normal form. Completion `.slice(1).split('/')`s
   it (module-paths.ts: `folderOf`, `modulePaths`), and so do `resolvedImportPath` and
   `relativePath` with the importer. Returning the absolute `ImportPath` (segments) from
   resolution, and spelling it once at the id, removes the re-parse and the four hand splits.
   Keep `moduleIdOf`'s string validation only for strings from outside (files).
3. **Normalize at construction: `stdModuleId` skips the check `projectModuleId` now makes.** The two
   constructors of one branded type disagree. Route `stdModuleId` through `moduleIdOf` too, or say
   why std names are trusted.
4. Nit, Readability: `pathOf(printer, d)` (formatter/imports.ts) runs `simplifiedImportOf` up to
   four times per declaration (twice in `mergedByPath`, once for `Statement.path`, once in
   `printedPath`). Compute it once per declaration in `mergedByPath` and carry it.
5. Nit, scout rule: the `FormattingFacts` doc ("Both maps refer to…", printer.ts:18) is stale now
   that there is a third field, and that field is not a map.
6. Nit: in `stdlibLoader`, `name === undefined ||` is redundant because `text` is already
   undefined then.

## CORRECTNESS

1. In the spec sample `docs/spec/13-modules-and-packages/02-packages.md:16`,
   `import charge from 'billing/charge'` is still a bare path, which is now an error. The brief
   says "every sample". If §13.2 belongs to K4, ignore this.
2. A question, not a defect: `.`/`..` are normalized before `/pkg` is substituted, so in a future
   mounted package `/pkg/../x` means `/x`, not a sibling of the mount. That matches §13.1 as
   written (`/pkg/../std/json` is `/std/json`). Confirm that this is meant before K3/K5 wire
   mounts in.

## Root causes / design

- Narrowing the id space (which K2 had to do) turned "file" and "module" into two different sets.
  The phase changed the producers (`moduleIdOfFile` → `| undefined`) and let each consumer improvise.
  That is why must-fix 1 shows up in three shapes. When a total function becomes partial, the
  owner of the new case should decide it once, at the boundary where it enters (source discovery).
- "Package = first segment" is implicit knowledge, held in `packageOf` and again in `moduleIdOf`.
  It is the one assumption K3/K5 will break, so give it exactly one home now (debt 1).

## ARCHITECTURE DOC

Still accurate: the loaders, the std list, `_endings` and the reuse index (`resolvedImportPath`, `simplifiedImportOf`) are all updated.

---

# Re-check at f09c4a412

VERDICT: **approve**

> Second witness, not authority: validate each point yourself and decide.

I re-read the code and ran the quick tests for import-paths, project, program and formatter
imports (121 passed). I did not run the full suite.

- Must-fix 1 is resolved. `Unloadable {path, reason}` gives one true message per reason, through
  one table (`unloadableMessages`, `satisfies Record`) used by every command. The editor treating
  such a file as a buffer is a sensible editor-side choice, not a double standard.
- Debt 1 is resolved: `isModulePath`/`packageOf` are the one home of where a package ends.
- Debt 2 is resolved: resolution returns `AbsolutePath`.
- Debt 3 is resolved: `stdModuleId` validates.
- Debt 4 is resolved: the formatter computes each path once.

Remaining, as debt only:

1. **DRY: `whyUnloadable` (project.ts) works out the reason a second time.** It mirrors
   `locateFile`'s decision, running `isFile` and then its own `startsWith('..')` outside test,
   which is not the normalization `moduleIdOfFile` applies. For example, a root file named
   `..x.ista` is not outside the project, but it gets the 'outside' message, not 'unnamed'.
   Better: `locateFile` (the producer) returns the reason itself, and `whyUnloadable` disappears.
2. A question, not a defect: plain `ista fmt` / `run` with no arguments still fails the whole
   project when one discovered file is unnamed, because `findProjectSources` lists it. With a true
   message that is a defensible loud failure. Skipping such files during discovery is the
   alternative. It is your decision.
3. The `FormattingFacts` doc nit is fixed.
